import { ethers } from 'ethers';

export const TUITION_PAYMENT_ABI = [
  'function payTuition(string invoiceId, string studentId, string semester) external payable',
  'function verifyPayment(string invoiceId) external view returns (bool paid, string studentId, string semester, address payer, uint256 amount, uint256 paidAt)',
  'function getStudentPaidInvoices(string studentId) external view returns (string[])',
  'function schoolWallet() external view returns (address)',
];

export function formatVnd(amount) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(Number(amount || 0));
}

export function shortenAddress(address) {
  if (!address || address.length < 10) return address || '';
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function shortenHash(hash) {
  if (!hash || hash.length < 14) return hash || '';
  return `${hash.slice(0, 10)}...${hash.slice(-6)}`;
}

export async function ensureNetwork(expectedChainId) {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('Không tìm thấy ví MetaMask. Vui lòng cài đặt MetaMask Extension trên trình duyệt.');
  }
  if (!expectedChainId) return;

  const targetHex = `0x${Number(expectedChainId).toString(16)}`;
  const currentHex = await window.ethereum.request({ method: 'eth_chainId' });

  if (currentHex.toLowerCase() === targetHex.toLowerCase()) {
    return;
  }

  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: targetHex }],
    });
  } catch (switchErr) {
    if (switchErr.code === 4902 && Number(expectedChainId) === 11155111) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: '0xaa36a7',
            chainName: 'Sepolia Testnet',
            nativeCurrency: { name: 'SepoliaETH', symbol: 'ETH', decimals: 18 },
            rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
            blockExplorerUrls: ['https://sepolia.etherscan.io'],
          },
        ],
      });
    } else {
      throw new Error(
        `Vui lòng chuyển ví MetaMask sang đúng mạng (Chain ID: ${expectedChainId}).`
      );
    }
  }
}

export async function connectMetaMask(expectedChainId) {
  if (typeof window === 'undefined' || !window.ethereum) {
    throw new Error('Không tìm thấy ví MetaMask. Vui lòng cài đặt tiện ích MetaMask trên trình duyệt.');
  }

  await window.ethereum.request({ method: 'eth_requestAccounts' });
  if (expectedChainId) {
    await ensureNetwork(expectedChainId);
  }

  const provider = new ethers.BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  const account = await signer.getAddress();
  const network = await provider.getNetwork();
  const balanceWei = await provider.getBalance(account);

  return {
    provider,
    signer,
    account,
    chainId: Number(network.chainId),
    balanceEth: Number(ethers.formatEther(balanceWei)).toFixed(5),
  };
}

export async function payTuitionViaMetaMask({
  contractAddress,
  expectedChainId,
  invoiceCode,
  studentId,
  semester,
  amountEth,
  onStatusChange,
}) {
  if (!contractAddress || !ethers.isAddress(contractAddress)) {
    throw new Error('Smart Contract chưa được cấu hình. Vui lòng liên hệ quản trị viên.');
  }

  onStatusChange?.('Đang kết nối ví MetaMask...');
  const { signer } = await connectMetaMask(expectedChainId);

  const contract = new ethers.Contract(contractAddress, TUITION_PAYMENT_ABI, signer);
  const valueWei = ethers.parseEther(String(amountEth));

  onStatusChange?.('Vui lòng xác nhận giao dịch trên cửa sổ MetaMask...');
  const tx = await contract.payTuition(invoiceCode, studentId, semester, {
    value: valueWei,
  });

  onStatusChange?.(`Đã gửi giao dịch (${shortenHash(tx.hash)}). Đang chờ Blockchain xác nhận...`);
  const receipt = await tx.wait(1);

  if (!receipt || receipt.status !== 1) {
    throw new Error('Giao dịch trên Blockchain đã thất bại.');
  }

  return {
    txHash: tx.hash,
    blockNumber: receipt.blockNumber,
  };
}
