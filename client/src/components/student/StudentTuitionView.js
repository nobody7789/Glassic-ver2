import React, { useState, useEffect } from 'react';
import axios from 'axios';
import Link from 'next/link';
import {
  connectMetaMask,
  payTuitionViaMetaMask,
  formatVnd,
  shortenAddress,
  shortenHash,
} from '../../utils/web3';

const StudentTuitionView = () => {
  const [student, setStudent] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [blockchain, setBlockchain] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // MetaMask state
  const [wallet, setWallet] = useState(null);
  const [payingInvoiceCode, setPayingInvoiceCode] = useState(null);
  const [paymentStatusText, setPaymentStatusText] = useState('');

  const fetchMyTuition = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await axios.get('/api/users/tuition/my');
      setStudent(res.data.student);
      setInvoices(res.data.invoices || []);
      setBlockchain(res.data.blockchain || null);
    } catch (err) {
      setError(
        err.response?.data?.errors?.[0]?.message || 'Không thể tải danh sách học phí.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMyTuition();
  }, []);

  const handleConnectWallet = async () => {
    try {
      setError('');
      const info = await connectMetaMask(blockchain?.chainId);
      setWallet(info);
    } catch (err) {
      setError(err.message || 'Không thể kết nối ví MetaMask.');
    }
  };

  const handlePayInvoice = async (invoice) => {
    if (!blockchain?.isConfigured) {
      setError('Hệ thống chưa cấu hình địa chỉ Smart Contract. Vui lòng báo quản trị viên.');
      return;
    }

    try {
      setError('');
      setSuccessMsg('');
      setPayingInvoiceCode(invoice.invoiceCode);

      // Bước 1: Gửi giao dịch thật lên Smart Contract qua MetaMask
      const { txHash } = await payTuitionViaMetaMask({
        contractAddress: blockchain.contractAddress,
        expectedChainId: blockchain.chainId,
        invoiceCode: invoice.invoiceCode,
        studentId: student.studentId,
        semester: invoice.semester,
        amountEth: invoice.amountEth,
        onStatusChange: (msg) => setPaymentStatusText(msg),
      });

      // Bước 2: Gửi txHash về Backend để xác minh trực tiếp trên Blockchain và lưu DB
      setPaymentStatusText('Đang xác minh giao dịch On-chain với hệ thống...');
      const confirmRes = await axios.post(
        `/api/users/tuition/${invoice.invoiceCode}/confirm-payment`,
        { txHash }
      );

      setSuccessMsg(
        confirmRes.data.message ||
          `Thanh toán hóa đơn ${invoice.invoiceCode} thành công!`
      );

      // Cập nhật lại số dư ví & danh sách hóa đơn
      const refreshedWallet = await connectMetaMask(blockchain.chainId);
      setWallet(refreshedWallet);
      await fetchMyTuition();
    } catch (err) {
      console.warn('Lỗi thanh toán học phí:', err?.message || err);
      const userRejected = err?.code === 4001 || err?.code === 'ACTION_REJECTED';
      setError(
        userRejected
          ? 'Bạn đã hủy giao dịch trên ví MetaMask.'
          : err.response?.data?.errors?.[0]?.message ||
              err.reason ||
              err.message ||
              'Thanh toán thất bại. Vui lòng thử lại.'
      );
    } finally {
      setPayingInvoiceCode(null);
      setPaymentStatusText('');
    }
  };

  return (
    <div className="d-flex flex-column gap-3">
      {/* Header & MetaMask Card */}
      <div className="card border rounded-1 bg-white p-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <h5 className="fw-bold mb-1 text-dark">Học Phí & Thanh Toán MetaMask</h5>
            <div className="text-secondary small">
              Thanh toán học phí trực tiếp lên Blockchain ({blockchain?.networkName || 'Sepolia Testnet'}) và nhận biên lai xác minh vĩnh viễn.
            </div>
          </div>

          <div className="d-flex align-items-center gap-2">
            {wallet ? (
              <div className="border rounded-1 px-3 py-2 bg-light small">
                <div className="fw-semibold text-success">
                  ● Đã kết nối: <code>{shortenAddress(wallet.account)}</code>
                </div>
                <div className="text-secondary" style={{ fontSize: '12px' }}>
                  Số dư: <strong>{wallet.balanceEth} ETH</strong> (Chain ID: {wallet.chainId})
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleConnectWallet}
                className="btn btn-dark btn-sm rounded-1 px-3 py-2"
              >
                🦊 Kết nối ví MetaMask
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Alerts */}
      {paymentStatusText && (
        <div className="alert alert-info py-2 px-3 small rounded-1 mb-0 d-flex align-items-center gap-2">
          <div className="spinner-border spinner-border-sm" role="status" />
          <span>{paymentStatusText}</span>
        </div>
      )}
      {error && (
        <div className="alert alert-danger py-2 px-3 small rounded-1 mb-0">{error}</div>
      )}
      {successMsg && (
        <div className="alert alert-success py-2 px-3 small rounded-1 mb-0">{successMsg}</div>
      )}

      {/* Invoices List */}
      <div className="card border rounded-1 bg-white">
        <div className="p-3 border-bottom d-flex justify-content-between align-items-center">
          <span className="fw-semibold small text-uppercase text-secondary">
            Các Khoản Học Phí Của Bạn
          </span>
          <Link href="/verify" className="btn btn-outline-dark btn-sm rounded-1">
            Tra cứu & Xác minh biên lai
          </Link>
        </div>

        <div className="p-3">
          {loading ? (
            <div className="text-center py-4 text-secondary small">
              Đang tải thông tin học phí...
            </div>
          ) : invoices.length === 0 ? (
            <div className="text-center py-4 text-secondary small">
              Hiện tại bạn không có khoản học phí nào.
            </div>
          ) : (
            <div className="row g-3">
              {invoices.map((inv) => {
                const isPaid = inv.status === 'PAID';
                const isPaying = payingInvoiceCode === inv.invoiceCode;

                return (
                  <div className="col-12 col-lg-6" key={inv.invoiceCode}>
                    <div className="border rounded-1 p-3 h-100 d-flex flex-column justify-content-between bg-white">
                      <div>
                        <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                          <div>
                            <div className="fw-bold text-dark">{inv.title}</div>
                            <div className="text-secondary small">
                              Mã HĐ: <code>{inv.invoiceCode}</code> • Kỳ: {inv.semester}
                            </div>
                          </div>
                          {isPaid ? (
                            <span className="badge text-bg-success rounded-1">
                              Đã xác minh On-chain
                            </span>
                          ) : (
                            <span className="badge text-bg-warning rounded-1">Chưa đóng</span>
                          )}
                        </div>

                        <div className="bg-light rounded-1 p-2 px-3 mb-2 d-flex justify-content-between align-items-center">
                          <div>
                            <div className="text-secondary" style={{ fontSize: '11px' }}>
                              Số tiền học phí
                            </div>
                            <div className="fw-bold text-dark">{formatVnd(inv.amountVnd)}</div>
                          </div>
                          <div className="text-end">
                            <div className="text-secondary" style={{ fontSize: '11px' }}>
                              Thanh toán bằng ETH
                            </div>
                            <div className="fw-bold text-primary">{inv.amountEth} ETH</div>
                          </div>
                        </div>

                        <div className="small text-secondary mb-2">
                          Hạn đóng:{' '}
                          <strong>{new Date(inv.dueDate).toLocaleDateString('vi-VN')}</strong>
                          {inv.class ? ` • Lớp: ${inv.class.className}` : ''}
                        </div>

                        {isPaid && inv.txHash && (
                          <div className="border-top pt-2 mt-2 small">
                            <div>
                              <strong>Mã giao dịch:</strong>{' '}
                              {blockchain?.explorerBaseUrl ? (
                                <a
                                  href={`${blockchain.explorerBaseUrl}/tx/${inv.txHash}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-decoration-none font-monospace"
                                >
                                  {shortenHash(inv.txHash)} ↗
                                </a>
                              ) : (
                                <code>{shortenHash(inv.txHash)}</code>
                              )}
                            </div>
                            <div className="text-secondary" style={{ fontSize: '12px' }}>
                              Ví thanh toán: <code>{shortenAddress(inv.payerWallet)}</code> • Lúc:{' '}
                              {inv.paidAt
                                ? new Date(inv.paidAt).toLocaleString('vi-VN')
                                : '—'}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 pt-2 border-top d-flex justify-content-between align-items-center">
                        <Link
                          href={`/verify?q=${encodeURIComponent(inv.invoiceCode)}`}
                          className="btn btn-outline-secondary btn-sm rounded-1"
                        >
                          Xác minh biên lai
                        </Link>

                        {!isPaid && (
                          <button
                            type="button"
                            disabled={Boolean(payingInvoiceCode)}
                            onClick={() => handlePayInvoice(inv)}
                            className="btn btn-dark btn-sm rounded-1 px-3"
                          >
                            {isPaying ? 'Đang xử lý...' : `🦊 Đóng ${inv.amountEth} ETH`}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StudentTuitionView;
