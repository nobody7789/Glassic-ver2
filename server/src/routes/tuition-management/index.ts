import express from "express";
import type { Request, Response } from "express";
import { body } from "express-validator";
import {
  validateRequest,
  BadRequestError,
  NotFoundError,
} from "@xen-tickets/common";
import { EnrollmentStatus, TuitionStatus } from "@prisma/client";
import { prisma } from "../../service/prisma.js";
import { requireAdmin } from "../../middlewares/require-admin.js";
import { requireStudent } from "../../middlewares/require-student.js";
import {
  getBlockchainConfig,
  verifyInvoiceOnChain,
  verifyTransactionOnChain,
  findPaymentTxHashOnChain,
} from "../../service/blockchain.js";

const router = express.Router();

function generateInvoiceCode(semester: string, studentId: string): string {
  const cleanSem = semester
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 8);
  const cleanStudent = studentId
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase()
    .slice(0, 8);
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `INV-${cleanSem || "FEE"}-${cleanStudent}-${rand}`;
}

// =========================================================================
// 1. PUBLIC: Lấy cấu hình Blockchain (Contract address, Chain ID, Explorer)
// =========================================================================
router.get("/api/users/tuition/config", async (_req: Request, res: Response) => {
  const config = getBlockchainConfig();
  res.status(200).send({
    contractAddress: config.contractAddress,
    chainId: config.chainId,
    networkName: config.networkName,
    explorerBaseUrl: config.explorerBaseUrl,
    isConfigured: config.isConfigured,
  });
});

// =========================================================================
// 2. ADMIN: Danh sách toàn bộ hóa đơn học phí + thống kê
// =========================================================================
router.get(
  "/api/users/tuition",
  requireAdmin,
  async (req: Request, res: Response) => {
    const { status, semester, classId } = req.query;

    const where: Record<string, unknown> = {};
    if (status && Object.values(TuitionStatus).includes(status as TuitionStatus)) {
      where.status = status;
    }
    if (semester && typeof semester === "string" && semester.trim()) {
      where.semester = { contains: semester.trim(), mode: "insensitive" };
    }
    if (classId && typeof classId === "string" && classId.trim()) {
      where.classId = classId.trim();
    }

    const invoices = await prisma.tuitionInvoice.findMany({
      where,
      include: {
        student: {
          select: {
            studentId: true,
            studentName: true,
            email: true,
            phoneNumber: true,
          },
        },
        class: {
          select: {
            classId: true,
            className: true,
            grade: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const summary = {
      totalInvoices: invoices.length,
      paidCount: invoices.filter((i) => i.status === TuitionStatus.PAID).length,
      unpaidCount: invoices.filter((i) => i.status === TuitionStatus.UNPAID).length,
      totalVnd: invoices.reduce((acc, i) => acc + i.amountVnd, 0),
      collectedVnd: invoices
        .filter((i) => i.status === TuitionStatus.PAID)
        .reduce((acc, i) => acc + i.amountVnd, 0),
    };

    res.status(200).send({ invoices, summary });
  }
);

// =========================================================================
// 3. ADMIN: Tạo hóa đơn học phí cho 1 học sinh hoặc hàng loạt cho cả lớp
// =========================================================================
router.post(
  "/api/users/tuition",
  requireAdmin,
  [
    body("title").trim().notEmpty().withMessage("Tên khoản học phí là bắt buộc"),
    body("semester").trim().notEmpty().withMessage("Học kỳ / đợt thu là bắt buộc"),
    body("amountVnd")
      .isInt({ min: 1000 })
      .withMessage("Số tiền VNĐ phải là số nguyên >= 1,000"),
    body("amountEth")
      .trim()
      .custom((val) => {
        const num = Number(val);
        if (Number.isNaN(num) || num <= 0) {
          throw new Error("Số tiền ETH phải là số dương (VD: 0.001)");
        }
        return true;
      }),
    body("dueDate").isISO8601().withMessage("Hạn đóng không hợp lệ"),
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    const {
      studentId,
      classId,
      title,
      semester,
      amountVnd,
      amountEth,
      dueDate,
      notes,
    } = req.body;

    if (!studentId && !classId) {
      throw new BadRequestError(
        "Vui lòng chọn ít nhất một Học sinh hoặc một Lớp học để tạo hóa đơn."
      );
    }

    const parsedDueDate = new Date(dueDate);
    const amountEthStr = String(amountEth).trim();

    // Trường hợp 1: Tạo hóa đơn cho 1 học sinh cụ thể
    if (studentId) {
      const student = await prisma.student.findUnique({
        where: { studentId: String(studentId) },
      });
      if (!student) {
        throw new NotFoundError();
      }

      const invoice = await prisma.tuitionInvoice.create({
        data: {
          invoiceCode: generateInvoiceCode(semester, student.studentId),
          studentId: student.studentId,
          classId: classId ? String(classId) : null,
          title: String(title).trim(),
          semester: String(semester).trim(),
          amountVnd: Number(amountVnd),
          amountEth: amountEthStr,
          dueDate: parsedDueDate,
          notes: notes ? String(notes).trim() : null,
        },
        include: {
          student: { select: { studentId: true, studentName: true } },
          class: { select: { classId: true, className: true } },
        },
      });

      return res.status(201).send({
        message: "Đã tạo hóa đơn học phí thành công.",
        createdCount: 1,
        invoices: [invoice],
      });
    }

    // Trường hợp 2: Tạo hàng loạt cho tất cả học sinh ACTIVE trong lớp
    const enrollments = await prisma.student_Class.findMany({
      where: {
        classId: String(classId),
        status: EnrollmentStatus.ACTIVE,
      },
      include: { student: true },
    });

    if (enrollments.length === 0) {
      throw new BadRequestError(
        "Lớp học này chưa có học sinh nào đang theo học (ACTIVE)."
      );
    }

    const createdInvoices = await prisma.$transaction(
      enrollments.map((enr) =>
        prisma.tuitionInvoice.create({
          data: {
            invoiceCode: generateInvoiceCode(semester, enr.studentId),
            studentId: enr.studentId,
            classId: String(classId),
            title: String(title).trim(),
            semester: String(semester).trim(),
            amountVnd: Number(amountVnd),
            amountEth: amountEthStr,
            dueDate: parsedDueDate,
            notes: notes ? String(notes).trim() : null,
          },
        })
      )
    );

    return res.status(201).send({
      message: `Đã tạo ${createdInvoices.length} hóa đơn học phí cho lớp ${classId}.`,
      createdCount: createdInvoices.length,
      invoices: createdInvoices,
    });
  }
);

// =========================================================================
// 4. ADMIN: Xóa hóa đơn (chỉ cho phép xóa khi CHƯA thanh toán)
// =========================================================================
router.delete(
  "/api/users/tuition/:invoiceCode",
  requireAdmin,
  async (req: Request, res: Response) => {
    const invoiceCode = String(req.params.invoiceCode);
    const invoice = await prisma.tuitionInvoice.findUnique({
      where: { invoiceCode },
    });

    if (!invoice) {
      throw new NotFoundError();
    }

    if (invoice.status === TuitionStatus.PAID) {
      throw new BadRequestError(
        "Không thể xóa hóa đơn đã được thanh toán và ghi nhận trên Blockchain."
      );
    }

    await prisma.tuitionInvoice.delete({
      where: { invoiceCode },
    });

    res.status(204).send({});
  }
);

// =========================================================================
// 5. STUDENT: Xem danh sách hóa đơn học phí của bản thân
// =========================================================================
router.get(
  "/api/users/tuition/my",
  requireStudent,
  async (req: Request, res: Response) => {
    const student = await prisma.student.findUnique({
      where: { userId: req.currentUser2!.userId },
    });

    if (!student) {
      throw new NotFoundError();
    }

    const invoices = await prisma.tuitionInvoice.findMany({
      where: { studentId: student.studentId },
      include: {
        class: {
          select: { classId: true, className: true, grade: true },
        },
      },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }],
    });

    const config = getBlockchainConfig();

    res.status(200).send({
      student: {
        studentId: student.studentId,
        studentName: student.studentName,
      },
      invoices,
      blockchain: {
        contractAddress: config.contractAddress,
        chainId: config.chainId,
        networkName: config.networkName,
        explorerBaseUrl: config.explorerBaseUrl,
        isConfigured: config.isConfigured,
      },
    });
  }
);

// =========================================================================
// 6. STUDENT: Xác nhận thanh toán sau khi gửi giao dịch MetaMask
//    Backend tự động xác minh trực tiếp trên Smart Contract trước khi đổi PAID
// =========================================================================
router.post(
  "/api/users/tuition/:invoiceCode/confirm-payment",
  requireStudent,
  [
    body("txHash")
      .trim()
      .matches(/^0x([A-Fa-f0-9]{64})$/)
      .withMessage("Mã giao dịch (txHash) không hợp lệ"),
  ],
  validateRequest,
  async (req: Request, res: Response) => {
    const invoiceCode = String(req.params.invoiceCode);
    const { txHash } = req.body;

    const student = await prisma.student.findUnique({
      where: { userId: req.currentUser2!.userId },
    });
    if (!student) {
      throw new NotFoundError();
    }

    const invoice = await prisma.tuitionInvoice.findUnique({
      where: { invoiceCode },
    });
    if (!invoice || invoice.studentId !== student.studentId) {
      throw new NotFoundError();
    }

    if (invoice.status === TuitionStatus.PAID) {
      throw new BadRequestError("Hóa đơn này đã được thanh toán trước đó.");
    }

    // Xác minh giao dịch thật trực tiếp trên Blockchain
    let verifiedProof;
    try {
      verifiedProof = await verifyTransactionOnChain(
        txHash,
        invoice.invoiceCode,
        invoice.amountEth
      );
    } catch (err: any) {
      throw new BadRequestError(
        err?.message || "Không thể xác minh giao dịch trên Blockchain."
      );
    }

    const updated = await prisma.tuitionInvoice.update({
      where: { invoiceCode },
      data: {
        status: TuitionStatus.PAID,
        txHash,
        payerWallet: verifiedProof.payer,
        contractAddress: verifiedProof.contractAddress,
        chainId: verifiedProof.chainId,
        paidAt: verifiedProof.paidAt
          ? new Date(verifiedProof.paidAt)
          : new Date(),
      },
      include: {
        class: { select: { classId: true, className: true, grade: true } },
      },
    });

    res.status(200).send({
      message: "Thanh toán đã được xác minh trên Blockchain và cập nhật thành công!",
      invoice: updated,
      onChain: verifiedProof,
    });
  }
);

// =========================================================================
// 7. PUBLIC: Xác minh học phí công khai (bằng mã hóa đơn hoặc txHash)
//    Đối chiếu dữ liệu Database với dữ liệu bất biến trên Smart Contract
// =========================================================================
router.get(
  "/api/users/tuition/verify/:query",
  async (req: Request, res: Response) => {
    const query = String(req.params.query || "").trim();
    if (!query) {
      throw new BadRequestError("Vui lòng nhập mã hóa đơn hoặc mã giao dịch (txHash).");
    }

    const isTxHash = /^0x([A-Fa-f0-9]{64})$/.test(query);

    const invoice = await prisma.tuitionInvoice.findFirst({
      where: isTxHash ? { txHash: query } : { invoiceCode: query },
      include: {
        student: {
          select: {
            studentId: true,
            studentName: true,
          },
        },
        class: {
          select: {
            classId: true,
            className: true,
            grade: true,
          },
        },
      },
    });

    const config = getBlockchainConfig();
    const invoiceCodeToCheck = invoice ? invoice.invoiceCode : !isTxHash ? query : null;

    let onChain = null;
    let onChainError: string | null = null;

    if (invoiceCodeToCheck && config.isConfigured) {
      try {
        onChain = await verifyInvoiceOnChain(invoiceCodeToCheck);
      } catch (err: any) {
        onChainError = err?.message || "Lỗi kết nối Blockchain RPC";
      }
    } else if (!config.isConfigured) {
      onChainError = "Smart Contract chưa được cấu hình trên server.";
    }

    const mismatchReasons: string[] = [];
    if (invoice && onChain) {
      if (invoice.status === TuitionStatus.PAID && !onChain.paid) {
        mismatchReasons.push(
          "Cảnh báo: Database ghi nhận ĐÃ ĐÓNG nhưng Smart Contract chưa có dữ liệu thanh toán!"
        );
      }
      if (invoice.status !== TuitionStatus.PAID && onChain.paid) {
        mismatchReasons.push(
          "Smart Contract đã ghi nhận thanh toán nhưng Database chưa đồng bộ."
        );
      }
      if (
        onChain.paid &&
        onChain.studentId &&
        onChain.studentId !== invoice.studentId
      ) {
        mismatchReasons.push(
          `Mã học sinh không khớp (DB: ${invoice.studentId}, Blockchain: ${onChain.studentId}).`
        );
      }
    }

    const verified = Boolean(
      onChain?.paid && mismatchReasons.length === 0
    );

    const txHash = invoice?.txHash || (isTxHash ? query : null);
    const explorerTxUrl =
      txHash && config.explorerBaseUrl
        ? `${config.explorerBaseUrl}/tx/${txHash}`
        : null;

    res.status(200).send({
      query,
      foundInDb: Boolean(invoice),
      invoice,
      onChain,
      onChainError,
      verified,
      mismatchReasons,
      explorerTxUrl,
      blockchain: {
        contractAddress: config.contractAddress,
        chainId: config.chainId,
        networkName: config.networkName,
        isConfigured: config.isConfigured,
      },
    });
  }
);

// =========================================================================
// 8. PUBLIC/SYNC: Đồng bộ hóa đơn từ Blockchain về Database nếu đã đóng On-chain
// =========================================================================
router.post(
  "/api/users/tuition/:invoiceCode/sync",
  async (req: Request, res: Response) => {
    const invoiceCode = String(req.params.invoiceCode || "").trim();
    const invoice = await prisma.tuitionInvoice.findUnique({
      where: { invoiceCode },
    });

    if (!invoice) {
      throw new NotFoundError();
    }

    if (invoice.status === TuitionStatus.PAID) {
      return res.status(200).send({
        message: "Hóa đơn đã được đồng bộ trước đó.",
        invoice,
      });
    }

    const onChain = await verifyInvoiceOnChain(invoiceCode);
    if (!onChain.paid) {
      throw new BadRequestError(
        "Smart Contract chưa ghi nhận thanh toán cho hóa đơn này."
      );
    }

    const txHash = await findPaymentTxHashOnChain(invoiceCode);

    const updated = await prisma.tuitionInvoice.update({
      where: { invoiceCode },
      data: {
        status: TuitionStatus.PAID,
        txHash: txHash || invoice.txHash,
        payerWallet: onChain.payer,
        contractAddress: onChain.contractAddress,
        chainId: onChain.chainId,
        paidAt: onChain.paidAt ? new Date(onChain.paidAt) : new Date(),
      },
    });

    return res.status(200).send({
      message: "Đã đồng bộ dữ liệu thanh toán từ Blockchain về Database thành công!",
      invoice: updated,
      onChain,
    });
  }
);

export { router as tuitionManagementRouter };
