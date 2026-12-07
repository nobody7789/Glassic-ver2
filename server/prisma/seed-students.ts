import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { Password } from "../src/service/password.js";

const prisma = new PrismaClient();

const FIRST_NAMES = [
  "Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng",
  "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý"
];

const MIDDLE_MALE = ["Văn", "Minh", "Đức", "Quốc", "Gia", "Hoàng", "Hữu", "Tuấn"];
const MIDDLE_FEMALE = ["Thị", "Ngọc", "Phương", "Thanh", "Thu", "Khánh", "Bảo", "Mai"];

const LAST_MALE = ["An", "Bảo", "Cường", "Dũng", "Đạt", "Hải", "Huy", "Khoa", "Long", "Nam", "Phong", "Quân", "Sơn", "Thịnh", "Trung"];
const LAST_FEMALE = ["Anh", "Châu", "Dung", "Hà", "Hương", "Lan", "Linh", "Mai", "Ngân", "Nhi", "Phương", "Quỳnh", "Thảo", "Trang", "Vy"];

const ADDRESSES = [
  "Quận Cầu Giấy, Hà Nội",
  "Quận Đống Đa, Hà Nội",
  "Quận Ba Đình, Hà Nội",
  "Quận Hai Bà Trưng, Hà Nội",
  "Quận Thanh Xuân, Hà Nội",
  "Quận Hoàn Kiếm, Hà Nội",
  "Quận Tây Hồ, Hà Nội",
  "Quận Long Biên, Hà Nội",
  "Quận Hà Đông, Hà Nội",
  "Quận Nam Từ Liêm, Hà Nội",
];

async function main() {
  const defaultPasswordHash = await Password.toHash("123456");
  let createdCount = 0;
  let skippedCount = 0;

  for (let i = 1; i <= 30; i++) {
    const num = String(i).padStart(3, "0");
    const studentId = `HS${num}`;
    const userId = `USR-${studentId}`;
    const username = `hs${num}`;
    const email = `hs${num}@glassic.edu.vn`;

    const existing = await prisma.student.findUnique({ where: { studentId } });
    if (existing) {
      skippedCount++;
      continue;
    }

    const existingUser = await prisma.user.findUnique({ where: { userId } });
    if (existingUser) {
      skippedCount++;
      continue;
    }

    const isMale = i % 2 === 1;
    const firstName = FIRST_NAMES[(i - 1) % FIRST_NAMES.length];
    const middleName = isMale
      ? MIDDLE_MALE[(i - 1) % MIDDLE_MALE.length]
      : MIDDLE_FEMALE[(i - 1) % MIDDLE_FEMALE.length];
    const lastName = isMale
      ? LAST_MALE[Math.floor((i - 1) / 2) % LAST_MALE.length]
      : LAST_FEMALE[Math.floor((i - 1) / 2) % LAST_FEMALE.length];

    const studentName = `${firstName} ${middleName} ${lastName}`;
    const year = 2008 + (i % 3);
    const month = String(((i * 3) % 12) + 1).padStart(2, "0");
    const day = String(((i * 7) % 28) + 1).padStart(2, "0");
    const dateOfBirth = `${year}-${month}-${day}`;
    const phoneNumber = `09${String(10000000 + i * 12345).slice(0, 8)}`;
    const gender = isMale ? "Nam" : "Nữ";
    const address = ADDRESSES[(i - 1) % ADDRESSES.length] ?? "Hà Nội";

    await prisma.user.create({
      data: {
        userId,
        username,
        password: defaultPasswordHash,
        role: "STUDENT",
        student: {
          create: {
            studentId,
            studentName,
            dateOfBirth,
            phoneNumber,
            email,
            gender,
            address,
          },
        },
      },
    });

    createdCount++;
  }

  console.log(`Seed complete: created ${createdCount} students, skipped ${skippedCount} existing.`);
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
