import { ethers } from "ethers";

export const TUITION_PAYMENT_ABI = [
  "function payTuition(string invoiceId, string studentId, string semester) external payable",
  "function verifyPayment(string invoiceId) external view returns (bool paid, string studentId, string semester, address payer, uint256 amount, uint256 paidAt)",
  "function getStudentPaidInvoices(string studentId) external view returns (string[])",
  "function schoolWallet() external view returns (address)",
  "function owner() external view returns (address)",
  "function totalPaymentsCount() external view returns (uint256)",
  "function totalAmountCollected() external view returns (uint256)",
  "event TuitionPaid(bytes32 indexed invoiceKey, bytes32 indexed studentKey, string invoiceId, string studentId, string semester, address indexed payer, uint256 amount, uint256 paidAt)"
];

export interface BlockchainConfig {
  rpcUrl: string;
  contractAddress: string;
  chainId: number;
  networkName: string;
  explorerBaseUrl: string;
  isConfigured: boolean;
}

export function getBlockchainConfig(): BlockchainConfig {
  const rpcUrl =
    process.env.BLOCKCHAIN_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  const contractAddress = (process.env.TUITION_CONTRACT_ADDRESS || "").trim();
  const chainId = Number(process.env.BLOCKCHAIN_CHAIN_ID || 11155111);

  const isSepolia = chainId === 11155111;
  const isLocal = chainId === 31337;

  return {
    rpcUrl,
    contractAddress,
    chainId,
    networkName: isSepolia
      ? "Ethereum Sepolia Testnet"
      : isLocal
      ? "Hardhat Localhost"
      : `EVM Network (${chainId})`,
    explorerBaseUrl: isSepolia ? "https://sepolia.etherscan.io" : "",
    isConfigured: ethers.isAddress(contractAddress),
  };
}

function getProviderAndContract() {
  const config = getBlockchainConfig();
  if (!config.isConfigured) {
    throw new Error(
      "Smart Contract chưa được cấu hình (thiếu TUITION_CONTRACT_ADDRESS trong server/.env)."
    );
  }
  const provider = new ethers.JsonRpcProvider(config.rpcUrl);
  const contract = new ethers.Contract(
    config.contractAddress,
    TUITION_PAYMENT_ABI,
    provider
  );
  return { config, provider, contract };
}

export interface OnChainPaymentInfo {
  paid: boolean;
  studentId: string;
  semester: string;
  payer: string;
  amountWei: string;
  amountEth: string;
  paidAt: string | null;
  contractAddress: string;
  chainId: number;
}

export async function verifyInvoiceOnChain(
  invoiceCode: string
): Promise<OnChainPaymentInfo> {
  const { config, contract } = getProviderAndContract();
  const verifyFn = contract.getFunction("verifyPayment");
  const res = await verifyFn(invoiceCode);

  const paid = Boolean(res[0]);
  const studentId = String(res[1] || "");
  const semester = String(res[2] || "");
  const payer = String(res[3] || ethers.ZeroAddress);
  const amountWei: bigint = BigInt(res[4] || 0n);
  const paidAtUnix = Number(res[5] || 0);

  return {
    paid,
    studentId,
    semester,
    payer,
    amountWei: amountWei.toString(),
    amountEth: ethers.formatEther(amountWei),
    paidAt: paidAtUnix > 0 ? new Date(paidAtUnix * 1000).toISOString() : null,
    contractAddress: config.contractAddress,
    chainId: config.chainId,
  };
}

export async function verifyTransactionOnChain(
  txHash: string,
  expectedInvoiceCode: string,
  expectedAmountEth: string
) {
  const { config, provider } = getProviderAndContract();

  if (!/^0x([A-Fa-f0-9]{64})$/.test(txHash)) {
    throw new Error("Mã giao dịch (txHash) không đúng định dạng 0x...");
  }

  const expectedWei = ethers.parseEther(expectedAmountEth);

  let receipt = null;
  let tx = null;
  let onChain: OnChainPaymentInfo | null = null;

  // Retry toi da 6 lan (cach nhau 2s) de tranh do tre dong bo giua MetaMask RPC va Server RPC
  for (let attempt = 0; attempt < 6; attempt++) {
    [receipt, tx] = await Promise.all([
      provider.getTransactionReceipt(txHash),
      provider.getTransaction(txHash),
    ]);

    if (receipt && tx) {
      if (receipt.status !== 1) {
        throw new Error("Giao dịch trên Blockchain đã thất bại (reverted).");
      }
      if (!tx.to || tx.to.toLowerCase() !== config.contractAddress.toLowerCase()) {
        throw new Error(
          "Giao dịch không gửi tới đúng địa chỉ Smart Contract học phí của hệ thống."
        );
      }

      onChain = await verifyInvoiceOnChain(expectedInvoiceCode);
      if (onChain.paid) {
        break;
      }
    }

    if (attempt < 5) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  if (!receipt || !tx) {
    throw new Error(
      "Chưa tìm thấy giao dịch trên Blockchain. Vui lòng đợi vài giây rồi thử lại."
    );
  }

  if (!onChain || !onChain.paid) {
    throw new Error(
      "Smart Contract chưa ghi nhận thanh toán cho mã hóa đơn này."
    );
  }

  const paidWei = BigInt(onChain.amountWei);
  if (paidWei < expectedWei) {
    throw new Error(
      `Số tiền thanh toán trên Blockchain (${onChain.amountEth} ETH) nhỏ hơn học phí yêu cầu (${expectedAmountEth} ETH).`
    );
  }

  return {
    ...onChain,
    txHash,
    blockNumber: receipt.blockNumber,
  };
}

export async function findPaymentTxHashOnChain(
  invoiceCode: string
): Promise<string | null> {
  try {
    const { provider, contract } = getProviderAndContract();
    const invoiceKey = ethers.keccak256(ethers.toUtf8Bytes(invoiceCode));
    const latestBlock = await provider.getBlockNumber();
    const fromBlock = Math.max(0, latestBlock - 50000);
    const filter = contract.filters.TuitionPaid!(invoiceKey);
    const events = await contract.queryFilter(filter, fromBlock, latestBlock);
    if (events.length > 0) {
      return events[events.length - 1]!.transactionHash;
    }
  } catch (err) {
    console.warn("Could not query TuitionPaid event logs:", err);
  }
  return null;
}
