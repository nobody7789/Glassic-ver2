-- CreateEnum
CREATE TYPE "TuitionStatus" AS ENUM ('UNPAID', 'PAID', 'CANCELLED');

-- CreateTable
CREATE TABLE "TuitionInvoice" (
    "id" SERIAL NOT NULL,
    "invoiceCode" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "classId" TEXT,
    "title" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "amountVnd" INTEGER NOT NULL,
    "amountEth" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "status" "TuitionStatus" NOT NULL DEFAULT 'UNPAID',
    "txHash" TEXT,
    "payerWallet" TEXT,
    "contractAddress" TEXT,
    "chainId" INTEGER,
    "paidAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TuitionInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TuitionInvoice_invoiceCode_key" ON "TuitionInvoice"("invoiceCode");

-- CreateIndex
CREATE UNIQUE INDEX "TuitionInvoice_txHash_key" ON "TuitionInvoice"("txHash");

-- AddForeignKey
ALTER TABLE "TuitionInvoice" ADD CONSTRAINT "TuitionInvoice_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("studentId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TuitionInvoice" ADD CONSTRAINT "TuitionInvoice_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("classId") ON DELETE SET NULL ON UPDATE CASCADE;
