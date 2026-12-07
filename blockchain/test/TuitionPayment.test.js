const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("TuitionPayment", function () {
  async function deployFixture() {
    const [owner, schoolWallet, student1, student2] = await ethers.getSigners();
    const TuitionPayment = await ethers.getContractFactory("TuitionPayment");
    const contract = await TuitionPayment.deploy(schoolWallet.address);
    await contract.waitForDeployment();
    return { contract, owner, schoolWallet, student1, student2 };
  }

  it("should pay tuition, transfer ETH to school wallet, and allow verification", async function () {
    const { contract, schoolWallet, student1 } = await deployFixture();
    const amount = ethers.parseEther("0.01");

    const balanceBefore = await ethers.provider.getBalance(schoolWallet.address);

    await expect(
      contract
        .connect(student1)
        .payTuition("INV-2026-001", "HS001", "HK1-2026", { value: amount })
    ).to.emit(contract, "TuitionPaid");

    const balanceAfter = await ethers.provider.getBalance(schoolWallet.address);
    expect(balanceAfter - balanceBefore).to.equal(amount);

    const result = await contract.verifyPayment("INV-2026-001");
    expect(result.paid).to.equal(true);
    expect(result.studentId).to.equal("HS001");
    expect(result.semester).to.equal("HK1-2026");
    expect(result.payer).to.equal(student1.address);
    expect(result.amount).to.equal(amount);
    expect(result.paidAt).to.be.greaterThan(0);

    const paidInvoices = await contract.getStudentPaidInvoices("HS001");
    expect(paidInvoices).to.deep.equal(["INV-2026-001"]);
  });

  it("should prevent duplicate payment for the same invoice", async function () {
    const { contract, student1 } = await deployFixture();
    const amount = ethers.parseEther("0.005");

    await contract
      .connect(student1)
      .payTuition("INV-2026-002", "HS001", "HK1-2026", { value: amount });

    await expect(
      contract
        .connect(student1)
        .payTuition("INV-2026-002", "HS001", "HK1-2026", { value: amount })
    ).to.be.revertedWith("Invoice already paid on-chain");
  });

  it("should return paid=false for unpaid invoice", async function () {
    const { contract } = await deployFixture();
    const result = await contract.verifyPayment("INV-NOT-EXIST");
    expect(result.paid).to.equal(false);
    expect(result.amount).to.equal(0);
  });

  it("should allow only owner to update school wallet", async function () {
    const { contract, owner, student1, student2 } = await deployFixture();

    await expect(
      contract.connect(student1).updateSchoolWallet(student2.address)
    ).to.be.revertedWith("Only owner can perform this action");

    await contract.connect(owner).updateSchoolWallet(student2.address);
    expect(await contract.schoolWallet()).to.equal(student2.address);
  });
});
