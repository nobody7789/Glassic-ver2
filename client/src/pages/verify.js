import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import axios from 'axios';
import { formatVnd } from '../utils/web3';

const VerifyTuitionPage = () => {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const performVerify = async (searchText) => {
    const trimmed = String(searchText || '').trim();
    if (!trimmed) return;

    try {
      setLoading(true);
      setError('');
      setResult(null);
      const res = await axios.get(
        `/api/users/tuition/verify/${encodeURIComponent(trimmed)}`
      );
      setResult(res.data);
    } catch (err) {
      setError(
        err.response?.data?.errors?.[0]?.message ||
          'Không thể thực hiện tra cứu xác minh. Vui lòng thử lại.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (router.isReady && router.query.q) {
      const initialQuery = String(router.query.q);
      setQuery(initialQuery);
      performVerify(initialQuery);
    }
  }, [router.isReady, router.query.q]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    router.push(`/verify?q=${encodeURIComponent(query.trim())}`, undefined, {
      shallow: true,
    });
    performVerify(query);
  };

  const handleSyncFromBlockchain = async () => {
    if (!result?.invoice?.invoiceCode) return;
    try {
      setSyncing(true);
      setError('');
      await axios.post(
        `/api/users/tuition/${encodeURIComponent(result.invoice.invoiceCode)}/sync`
      );
      await performVerify(result.invoice.invoiceCode);
    } catch (err) {
      setError(
        err.response?.data?.errors?.[0]?.message ||
          'Không thể đồng bộ từ Blockchain. Vui lòng thử lại.'
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="container py-5" style={{ maxWidth: '880px' }}>
      <div className="card border rounded-1 bg-white p-4 mb-4">
        <h4 className="fw-bold text-dark mb-1">
          Xác Minh Biên Lai Học Phí Trên Blockchain
        </h4>
        <p className="text-secondary small mb-3">
          Nhập <strong>Mã hóa đơn</strong> (VD: <code>INV-HK12026-HS001-XXXX</code>) hoặc{' '}
          <strong>Mã giao dịch Blockchain (txHash)</strong> để đối chiếu trực tiếp dữ liệu
          giữa hệ thống nhà trường và Smart Contract bất biến trên Ethereum.
        </p>

        <form onSubmit={handleSubmit} className="d-flex gap-2">
          <input
            type="text"
            className="form-control rounded-1"
            placeholder="Nhập mã hóa đơn (INV-...) hoặc mã giao dịch (0x...)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="submit"
            disabled={loading}
            className="btn btn-dark rounded-1 px-4 text-nowrap"
          >
            {loading ? 'Đang tra cứu...' : 'Xác minh'}
          </button>
        </form>
      </div>

      {error && (
        <div className="alert alert-danger rounded-1 small">{error}</div>
      )}

      {result && (
        <div className="d-flex flex-column gap-3">
          {/* Overall Status Banner */}
          <div
            className={`card border rounded-1 p-4 ${
              result.verified
                ? 'bg-success-subtle border-success'
                : result.mismatchReasons?.length > 0
                ? 'bg-danger-subtle border-danger'
                : 'bg-warning-subtle border-warning'
            }`}
          >
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <div>
                <h5 className="fw-bold mb-1">
                  {result.verified
                    ? '✓ HỢP LỆ — ĐÃ XÁC MINH TRÊN BLOCKCHAIN'
                    : result.mismatchReasons?.length > 0
                    ? '⚠ CẢNH BÁO — DỮ LIỆU KHÔNG KHỚP'
                    : 'CHƯA GHI NHẬN THANH TOÁN ON-CHAIN'}
                </h5>
                <div className="small">
                  Mạng: <strong>{result.blockchain?.networkName}</strong>
                  {result.blockchain?.contractAddress && (
                    <span className="ms-2">
                      • Contract: <code>{result.blockchain.contractAddress}</code>
                    </span>
                  )}
                </div>
              </div>

              {result.explorerTxUrl && (
                <a
                  href={result.explorerTxUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-dark btn-sm rounded-1 px-3"
                >
                  Xem giao dịch trên Etherscan ↗
                </a>
              )}
            </div>

            {result.mismatchReasons?.length > 0 && (
              <div className="mt-3">
                <ul className="mb-2 small text-danger fw-semibold">
                  {result.mismatchReasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
                {result.foundInDb &&
                  result.invoice?.status !== 'PAID' &&
                  result.onChain?.paid && (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={handleSyncFromBlockchain}
                      className="btn btn-dark btn-sm rounded-1 px-3"
                    >
                      {syncing
                        ? 'Đang đồng bộ từ Blockchain...'
                        : '🔄 Đồng bộ trạng thái từ Blockchain về Database'}
                    </button>
                  )}
              </div>
            )}

            {result.onChainError && (
              <div className="mt-2 small text-danger">
                Lưu ý Blockchain RPC: {result.onChainError}
              </div>
            )}
          </div>

          {/* Side-by-side Comparison */}
          <div className="row g-3">
            {/* Database Data */}
            <div className="col-md-6">
              <div className="card border rounded-1 bg-white p-3 h-100">
                <h6 className="fw-bold border-bottom pb-2 mb-3 text-dark">
                  1. Dữ Liệu Hệ Thống (Database)
                </h6>
                {result.foundInDb && result.invoice ? (
                  <dl className="row small mb-0">
                    <dt className="col-5 text-secondary">Mã hóa đơn</dt>
                    <dd className="col-7">
                      <code>{result.invoice.invoiceCode}</code>
                    </dd>

                    <dt className="col-5 text-secondary">Học sinh</dt>
                    <dd className="col-7 fw-semibold">
                      {result.invoice.student?.studentName} ({result.invoice.studentId})
                    </dd>

                    <dt className="col-5 text-secondary">Khoản thu</dt>
                    <dd className="col-7">
                      {result.invoice.title} ({result.invoice.semester})
                    </dd>

                    <dt className="col-5 text-secondary">Số tiền</dt>
                    <dd className="col-7">
                      {formatVnd(result.invoice.amountVnd)} ({result.invoice.amountEth} ETH)
                    </dd>

                    <dt className="col-5 text-secondary">Trạng thái DB</dt>
                    <dd className="col-7">
                      <span
                        className={`badge rounded-1 ${
                          result.invoice.status === 'PAID'
                            ? 'text-bg-success'
                            : 'text-bg-warning'
                        }`}
                      >
                        {result.invoice.status}
                      </span>
                    </dd>

                    <dt className="col-5 text-secondary">Thời gian đóng</dt>
                    <dd className="col-7">
                      {result.invoice.paidAt
                        ? new Date(result.invoice.paidAt).toLocaleString('vi-VN')
                        : '—'}
                    </dd>
                  </dl>
                ) : (
                  <div className="text-secondary small">
                    Không tìm thấy hóa đơn này trong cơ sở dữ liệu hệ thống.
                  </div>
                )}
              </div>
            </div>

            {/* Blockchain Data */}
            <div className="col-md-6">
              <div className="card border rounded-1 bg-white p-3 h-100">
                <h6 className="fw-bold border-bottom pb-2 mb-3 text-dark">
                  2. Bằng Chứng On-Chain (Smart Contract)
                </h6>
                {result.onChain?.paid ? (
                  <dl className="row small mb-0">
                    <dt className="col-5 text-secondary">Trạng thái</dt>
                    <dd className="col-7">
                      <span className="badge text-bg-success rounded-1">
                        PAID (Bất biến)
                      </span>
                    </dd>

                    <dt className="col-5 text-secondary">Mã học sinh</dt>
                    <dd className="col-7 fw-semibold">{result.onChain.studentId}</dd>

                    <dt className="col-5 text-secondary">Học kỳ</dt>
                    <dd className="col-7">{result.onChain.semester}</dd>

                    <dt className="col-5 text-secondary">Số tiền đã nộp</dt>
                    <dd className="col-7 fw-bold text-primary">
                      {result.onChain.amountEth} ETH
                    </dd>

                    <dt className="col-5 text-secondary">Ví người nộp</dt>
                    <dd className="col-7 text-break">
                      <code>{result.onChain.payer}</code>
                    </dd>

                    <dt className="col-5 text-secondary">Thời gian Block</dt>
                    <dd className="col-7">
                      {result.onChain.paidAt
                        ? new Date(result.onChain.paidAt).toLocaleString('vi-VN')
                        : '—'}
                    </dd>
                  </dl>
                ) : (
                  <div className="text-secondary small">
                    Smart Contract chưa có bản ghi thanh toán nào cho mã hóa đơn này.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VerifyTuitionPage;
