// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title TuitionPayment
 * @notice Smart contract thanh toan va xac minh hoc phi cho he thong quan ly hoc sinh Glassic
 */
contract TuitionPayment {
    address public owner;
    address public schoolWallet;

    struct PaymentRecord {
        string invoiceId;
        string studentId;
        string semester;
        address payer;
        uint256 amount;
        uint256 paidAt;
        bool exists;
    }

    // keccak256(invoiceId) => PaymentRecord
    mapping(bytes32 => PaymentRecord) private payments;

    // keccak256(studentId) => danh sach invoiceId da dong
    mapping(bytes32 => string[]) private studentPaidInvoices;

    uint256 public totalPaymentsCount;
    uint256 public totalAmountCollected;

    event TuitionPaid(
        bytes32 indexed invoiceKey,
        bytes32 indexed studentKey,
        string invoiceId,
        string studentId,
        string semester,
        address indexed payer,
        uint256 amount,
        uint256 paidAt
    );

    event SchoolWalletUpdated(address indexed oldWallet, address indexed newWallet);

    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can perform this action");
        _;
    }

    constructor(address _schoolWallet) {
        owner = msg.sender;
        schoolWallet = _schoolWallet == address(0) ? msg.sender : _schoolWallet;
    }

    /**
     * @notice Hoc sinh/phu huynh dong hoc phi cho mot hoa don cu the qua MetaMask
     * @param invoiceId Ma hoa don duy nhat tu he thong (VD: INV-2026-0001)
     * @param studentId Ma hoc sinh (VD: HS001)
     * @param semester Hoc ky / ten dot thu (VD: HK1-2026)
     */
    function payTuition(
        string calldata invoiceId,
        string calldata studentId,
        string calldata semester
    ) external payable {
        require(bytes(invoiceId).length > 0, "Invoice ID is required");
        require(bytes(studentId).length > 0, "Student ID is required");
        require(msg.value > 0, "Payment amount must be greater than 0");

        bytes32 invoiceKey = keccak256(abi.encodePacked(invoiceId));
        require(!payments[invoiceKey].exists, "Invoice already paid on-chain");

        bytes32 studentKey = keccak256(abi.encodePacked(studentId));

        // Luu bang chung thanh toan truoc khi chuyen ETH (Checks-Effects-Interactions)
        payments[invoiceKey] = PaymentRecord({
            invoiceId: invoiceId,
            studentId: studentId,
            semester: semester,
            payer: msg.sender,
            amount: msg.value,
            paidAt: block.timestamp,
            exists: true
        });

        studentPaidInvoices[studentKey].push(invoiceId);
        totalPaymentsCount += 1;
        totalAmountCollected += msg.value;

        // Chuyen truc tiep hoc phi ve vi cua nha truong
        (bool sent, ) = payable(schoolWallet).call{value: msg.value}("");
        require(sent, "Failed to transfer ETH to school wallet");

        emit TuitionPaid(
            invoiceKey,
            studentKey,
            invoiceId,
            studentId,
            semester,
            msg.sender,
            msg.value,
            block.timestamp
        );
    }

    /**
     * @notice Xac minh cong khai trang thai dong hoc phi cua mot hoa don
     */
    function verifyPayment(
        string calldata invoiceId
    )
        external
        view
        returns (
            bool paid,
            string memory studentId,
            string memory semester,
            address payer,
            uint256 amount,
            uint256 paidAt
        )
    {
        bytes32 invoiceKey = keccak256(abi.encodePacked(invoiceId));
        PaymentRecord memory record = payments[invoiceKey];

        if (!record.exists) {
            return (false, "", "", address(0), 0, 0);
        }

        return (
            true,
            record.studentId,
            record.semester,
            record.payer,
            record.amount,
            record.paidAt
        );
    }

    /**
     * @notice Lay danh sach ma hoa don da thanh toan cua mot hoc sinh
     */
    function getStudentPaidInvoices(
        string calldata studentId
    ) external view returns (string[] memory) {
        bytes32 studentKey = keccak256(abi.encodePacked(studentId));
        return studentPaidInvoices[studentKey];
    }

    /**
     * @notice Cap nhat dia chi vi nhan hoc phi cua nha truong
     */
    function updateSchoolWallet(address _newSchoolWallet) external onlyOwner {
        require(_newSchoolWallet != address(0), "Invalid school wallet address");
        address oldWallet = schoolWallet;
        schoolWallet = _newSchoolWallet;
        emit SchoolWalletUpdated(oldWallet, _newSchoolWallet);
    }
}
