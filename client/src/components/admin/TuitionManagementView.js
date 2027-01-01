import React, { useState, useEffect } from 'react';
import axios from 'axios';
import Link from 'next/link';
import { formatVnd, shortenAddress, shortenHash } from '../../utils/web3';

const TuitionManagementView = ({ onAlertsUpdated }) => {
  const [invoices, setInvoices] = useState([]);
  const [dropoutReviewInvoices, setDropoutReviewInvoices] = useState([]);
  const [summary, setSummary] = useState({
    totalInvoices: 0,
    paidCount: 0,
    unpaidCount: 0,
    overdueCount: 0,
    lockedOverdueCount: 0,
    totalVnd: 0,
    collectedVnd: 0,
  });
  const [blockchainConfig, setBlockchainConfig] = useState(null);
  const [students, setStudents] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Filter
  const [statusFilter, setStatusFilter] = useState('');

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [targetType, setTargetType] = useState('student');
  const [formData, setFormData] = useState({
    studentId: '',
    classId: '',
    title: 'Học phí Học kỳ 1 - 2026',
    semester: 'HK1-2026',
    amountVnd: '2000000',
    amountEth: '0.001',
    dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0],
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);

  // Extend modal state
  const [extendingInvoice, setExtendingInvoice] = useState(null);
  const [newDueDate, setNewDueDate] = useState('');
  const [actionLoadingCode, setActionLoadingCode] = useState(null);

  const fetchAllData = async (filterStatus = statusFilter) => {
    try {
      setLoading(true);
      setError('');
      const params = filterStatus ? `?status=${filterStatus}` : '';
      const [tuitionRes, configRes, studentsRes, classesRes] = await Promise.all([
        axios.get(`/api/users/tuition${params}`),
        axios.get('/api/users/tuition/config'),
        axios.get('/api/users/students'),
        axios.get('/api/users/classes'),
      ]);

      setInvoices(tuitionRes.data.invoices || []);
      setDropoutReviewInvoices(tuitionRes.data.dropoutReviewInvoices || []);
      setSummary(tuitionRes.data.summary || summary);
      setBlockchainConfig(configRes.data);
      setStudents(
        Array.isArray(studentsRes.data)
          ? studentsRes.data
          : studentsRes.data.students || []
      );
      setClasses(
        Array.isArray(classesRes.data)
          ? classesRes.data
          : classesRes.data.classes || []
      );
      if (onAlertsUpdated) onAlertsUpdated();
    } catch (err) {
      console.error('Lỗi tải dữ liệu học phí:', err);
      setError(
        err.response?.data?.errors?.[0]?.message ||
          'Không thể tải danh sách học phí.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  const handleFilterChange = (newStatus) => {
    setStatusFilter(newStatus);
    fetchAllData(newStatus);
  };

  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccessMsg('');

    try {
      const payload = {
        title: formData.title,
        semester: formData.semester,
        amountVnd: Number(formData.amountVnd),
        amountEth: formData.amountEth,
        dueDate: new Date(`${formData.dueDate}T23:59:59`).toISOString(),
        notes: formData.notes,
        ...(targetType === 'student'
          ? { studentId: formData.studentId }
          : { classId: formData.classId }),
      };

      const res = await axios.post('/api/users/tuition', payload);
      setSuccessMsg(res.data.message || 'Đã tạo hóa đơn học phí thành công!');
      setShowCreateForm(false);
      await fetchAllData();
    } catch (err) {
      setError(
        err.response?.data?.errors?.[0]?.message ||
          'Không thể tạo hóa đơn học phí.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (invoiceCode) => {
    if (!window.confirm(`Bạn có chắc muốn xóa hóa đơn ${invoiceCode}?`)) return;
    try {
      await axios.delete(`/api/users/tuition/${invoiceCode}`);
      setSuccessMsg(`Đã xóa hóa đơn ${invoiceCode}.`);
      await fetchAllData();
    } catch (err) {
      setError(
        err.response?.data?.errors?.[0]?.message || 'Không thể xóa hóa đơn.'
      );
    }
  };

  const openExtendModal = (inv) => {
    setExtendingInvoice(inv);
    setNewDueDate(
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    );
  };

  const handleExtendDueDate = async (e) => {
    e.preventDefault();
    if (!extendingInvoice || !newDueDate) return;
    try {
      setActionLoadingCode(extendingInvoice.invoiceCode);
      setError('');
      const res = await axios.patch(
        `/api/users/tuition/${extendingInvoice.invoiceCode}/extend`,
        { newDueDate: new Date(`${newDueDate}T23:59:59`).toISOString() }
      );
      setSuccessMsg(res.data.message || 'Đã gia hạn hóa đơn thành công.');
      setExtendingInvoice(null);
      await fetchAllData();
    } catch (err) {
      setError(
        err.response?.data?.errors?.[0]?.message || 'Không thể gia hạn hóa đơn.'
      );
    } finally {
      setActionLoadingCode(null);
    }
  };

  const handleDropStudent = async (inv) => {
    const ok = window.confirm(
      `XÁC NHẬN CHO NGHỈ HỌC?\n\nHọc sinh: ${inv.student?.studentName} (${inv.studentId})\nHóa đơn: ${inv.invoiceCode} (quá hạn ${inv.overdueInfo?.overdueDays} ngày)\n\nHệ thống sẽ chuyển toàn bộ lớp đang học của học sinh này sang trạng thái DROPPED và hủy hóa đơn quá hạn.`
    );
    if (!ok) return;

    try {
      setActionLoadingCode(inv.invoiceCode);
      setError('');
      const res = await axios.post(
        `/api/users/tuition/${inv.invoiceCode}/drop-student`
      );
      setSuccessMsg(res.data.message || 'Đã cập nhật trạng thái nghỉ học.');
      await fetchAllData();
    } catch (err) {
      setError(
        err.response?.data?.errors?.[0]?.message ||
          'Không thể thực hiện cho nghỉ học.'
      );
    } finally {
      setActionLoadingCode(null);
    }
  };

  const renderStatusBadge = (inv) => {
    if (inv.status === 'PAID') {
      return <span className="badge text-bg-success rounded-1">Đã thanh toán</span>;
    }
    if (inv.status === 'CANCELLED') {
      return <span className="badge text-bg-secondary rounded-1">Đã hủy / Nghỉ học</span>;
    }
    const ov = inv.overdueInfo;
    if (ov?.overdueLevel >= 3) {
      return (
        <div className="d-flex flex-column gap-1">
          <span className="badge text-bg-danger rounded-1">
            Quá hạn ({ov.overdueDays} ngày)
          </span>
          <span className="text-danger fw-semibold" style={{ fontSize: '11px' }}>
            🔒 Đã khóa đóng tiền
          </span>
        </div>
      );
    }
    if (ov?.overdueLevel >= 1) {
      return (
        <div className="d-flex flex-column gap-1">
          <span className="badge text-bg-danger rounded-1">
            Quá hạn ({ov.overdueDays} ngày)
          </span>
          <span className="text-warning-emphasis" style={{ fontSize: '11px' }}>
            {ov.overdueLevel === 2 ? 'Đã bật popup nhắc' : 'Đã gửi nhắc nhở'}
          </span>
        </div>
      );
    }
    return <span className="badge text-bg-warning rounded-1">Chưa đóng</span>;
  };

  return (
    <div className="d-flex flex-column gap-3">
      {/* Header */}
      <div className="card border rounded-1 bg-white p-3">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <h5 className="fw-bold mb-1 text-dark">Quản Lý Học Phí (Blockchain)</h5>
            <div className="text-secondary small">
              Tạo khoản thu có hạn đóng, theo dõi thanh toán qua MetaMask, cảnh báo quá hạn 1/2/3 ngày và xác minh Smart Contract.
            </div>
          </div>
          <div className="d-flex gap-2">
            <Link href="/verify" className="btn btn-outline-dark btn-sm rounded-1 px-3">
              Trang Xác Minh Công Khai
            </Link>
            <button
              type="button"
              onClick={() => setShowCreateForm(!showCreateForm)}
              className="btn btn-dark btn-sm rounded-1 px-3"
            >
              {showCreateForm ? 'Đóng biểu mẫu' : '+ Tạo hóa đơn học phí'}
            </button>
          </div>
        </div>

        {/* Blockchain Config Banner */}
        {blockchainConfig && (
          <div
            className={`mt-3 p-2 px-3 rounded-1 small d-flex flex-wrap justify-content-between align-items-center gap-2 ${
              blockchainConfig.isConfigured
                ? 'bg-light border'
                : 'bg-warning-subtle border border-warning text-dark'
            }`}
          >
            <div>
              <strong>Mạng Blockchain:</strong> {blockchainConfig.networkName} (Chain ID:{' '}
              {blockchainConfig.chainId})
              {blockchainConfig.isConfigured ? (
                <span className="ms-3">
                  <strong>Smart Contract:</strong>{' '}
                  <code>{blockchainConfig.contractAddress}</code>
                </span>
              ) : (
                <span className="ms-2 text-danger fw-semibold">
                  Chưa cấu hình TUITION_CONTRACT_ADDRESS
                </span>
              )}
            </div>
            {blockchainConfig.isConfigured && blockchainConfig.explorerBaseUrl && (
              <a
                href={`${blockchainConfig.explorerBaseUrl}/address/${blockchainConfig.contractAddress}`}
                target="_blank"
                rel="noreferrer"
                className="text-decoration-none fw-semibold"
              >
                Xem Contract trên Etherscan ↗
              </a>
            )}
          </div>
        )}
      </div>

      {/* Alerts */}
      {error && (
        <div className="alert alert-danger py-2 px-3 small rounded-1 mb-0">{error}</div>
      )}
      {successMsg && (
        <div className="alert alert-success py-2 px-3 small rounded-1 mb-0">{successMsg}</div>
      )}

      {/* Cảnh báo Admin xem xét cho nghỉ học khi quá hạn > 3 ngày */}
      {dropoutReviewInvoices.length > 0 && (
        <div className="card border-danger rounded-1 bg-danger-subtle p-3">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <h6 className="fw-bold text-danger mb-0">
              ⚠️ Nhắc Nhở Admin: {dropoutReviewInvoices.length} Học Sinh Quá Hạn Học Phí Trên 3 Ngày (Đã Khóa Đóng Tiền)
            </h6>
            <span className="badge text-bg-danger rounded-1">
              Cần xem xét cho nghỉ học
            </span>
          </div>
          <p className="small text-dark mb-2">
            Các học sinh dưới đây đã quá hạn đóng học phí hơn 3 ngày nên hệ thống đã tự động khóa thanh toán. Admin vui lòng xem xét <strong>cho nghỉ học</strong> hoặc <strong>gia hạn hạn đóng</strong>:
          </p>
          <div className="d-flex flex-column gap-2">
            {dropoutReviewInvoices.map((inv) => (
              <div
                key={inv.invoiceCode}
                className="bg-white border border-danger-subtle rounded-1 p-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2 small"
              >
                <div>
                  <strong>
                    {inv.student?.studentName} ({inv.studentId})
                  </strong>{' '}
                  — <code>{inv.invoiceCode}</code> • {inv.title} •{' '}
                  <span className="text-danger fw-bold">
                    Quá hạn {inv.overdueInfo?.overdueDays} ngày
                  </span>{' '}
                  (Hạn: {new Date(inv.dueDate).toLocaleDateString('vi-VN')})
                </div>
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    disabled={actionLoadingCode === inv.invoiceCode}
                    onClick={() => openExtendModal(inv)}
                    className="btn btn-outline-dark btn-sm rounded-1"
                    style={{ fontSize: '12px' }}
                  >
                    Gia hạn thêm
                  </button>
                  <button
                    type="button"
                    disabled={actionLoadingCode === inv.invoiceCode}
                    onClick={() => handleDropStudent(inv)}
                    className="btn btn-danger btn-sm rounded-1"
                    style={{ fontSize: '12px' }}
                  >
                    Cho nghỉ học (DROPPED)
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="row g-3">
        <div className="col-6 col-lg-3">
          <div className="card border rounded-1 bg-white p-3">
            <div className="text-secondary small">Tổng hóa đơn</div>
            <div className="fs-4 fw-bold text-dark">{summary.totalInvoices}</div>
          </div>
        </div>
        <div className="col-6 col-lg-3">
          <div className="card border rounded-1 bg-white p-3">
            <div className="text-secondary small">Đã đóng (On-chain)</div>
            <div className="fs-4 fw-bold text-success">{summary.paidCount}</div>
          </div>
        </div>
        <div className="col-6 col-lg-3">
          <div className="card border rounded-1 bg-white p-3">
            <div className="text-secondary small">Quá hạn / Bị khóa (&gt;3 ngày)</div>
            <div className="fs-4 fw-bold text-danger">
              {summary.overdueCount || 0}{' '}
              <span className="fs-6 text-secondary fw-normal">
                ({summary.lockedOverdueCount || 0} khóa)
              </span>
            </div>
          </div>
        </div>
        <div className="col-6 col-lg-3">
          <div className="card border rounded-1 bg-white p-3">
            <div className="text-secondary small">Tổng đã thu (VNĐ)</div>
            <div className="fs-5 fw-bold text-dark">{formatVnd(summary.collectedVnd)}</div>
          </div>
        </div>
      </div>

      {/* Create Form */}
      {showCreateForm && (
        <div className="card border rounded-1 bg-white p-4">
          <h6 className="fw-bold mb-3">Tạo Khoản Thu Học Phí Mới</h6>
          <form onSubmit={handleCreateInvoice}>
            <div className="mb-3 d-flex gap-3">
              <div className="form-check">
                <input
                  className="form-check-input"
                  type="radio"
                  id="targetStudent"
                  checked={targetType === 'student'}
                  onChange={() => setTargetType('student')}
                />
                <label className="form-check-label small fw-semibold" htmlFor="targetStudent">
                  Tạo cho 1 học sinh
                </label>
              </div>
              <div className="form-check">
                <input
                  className="form-check-input"
                  type="radio"
                  id="targetClass"
                  checked={targetType === 'class'}
                  onChange={() => setTargetType('class')}
                />
                <label className="form-check-label small fw-semibold" htmlFor="targetClass">
                  Tạo hàng loạt cho cả lớp
                </label>
              </div>
            </div>

            <div className="row g-3">
              {targetType === 'student' ? (
                <div className="col-md-6">
                  <label className="form-label small fw-semibold">Chọn học sinh *</label>
                  <select
                    className="form-select form-select-sm rounded-1"
                    required
                    value={formData.studentId}
                    onChange={(e) => setFormData({ ...formData, studentId: e.target.value })}
                  >
                    <option value="">-- Chọn học sinh --</option>
                    {students.map((st) => (
                      <option key={st.studentId} value={st.studentId}>
                        {st.studentId} - {st.studentName}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="col-md-6">
                  <label className="form-label small fw-semibold">Chọn lớp học *</label>
                  <select
                    className="form-select form-select-sm rounded-1"
                    required
                    value={formData.classId}
                    onChange={(e) => setFormData({ ...formData, classId: e.target.value })}
                  >
                    <option value="">-- Chọn lớp học --</option>
                    {classes.map((cls) => (
                      <option key={cls.classId} value={cls.classId}>
                        {cls.classId} - {cls.className} ({cls.grade})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="col-md-6">
                <label className="form-label small fw-semibold">Học kỳ / Đợt thu *</label>
                <input
                  type="text"
                  className="form-control form-control-sm rounded-1"
                  required
                  value={formData.semester}
                  onChange={(e) => setFormData({ ...formData, semester: e.target.value })}
                  placeholder="VD: HK1-2026"
                />
              </div>

              <div className="col-md-6">
                <label className="form-label small fw-semibold">Tên khoản thu *</label>
                <input
                  type="text"
                  className="form-control form-control-sm rounded-1"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                />
              </div>

              <div className="col-md-6">
                <label className="form-label small fw-semibold">Hạn đóng học phí *</label>
                <input
                  type="date"
                  className="form-control form-control-sm rounded-1"
                  required
                  value={formData.dueDate}
                  onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                />
                <div className="form-text" style={{ fontSize: '11px' }}>
                  Quá hạn &gt;1 ngày: cảnh báo • &gt;2 ngày: popup khi vào • &gt;3 ngày: khóa đóng tiền &amp; nhắc Admin.
                </div>
              </div>

              <div className="col-md-4">
                <label className="form-label small fw-semibold">Số tiền tham chiếu (VNĐ) *</label>
                <input
                  type="number"
                  min="1000"
                  className="form-control form-control-sm rounded-1"
                  required
                  value={formData.amountVnd}
                  onChange={(e) => setFormData({ ...formData, amountVnd: e.target.value })}
                />
              </div>

              <div className="col-md-4">
                <label className="form-label small fw-semibold">
                  Số tiền thanh toán (ETH) *
                </label>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  className="form-control form-control-sm rounded-1"
                  required
                  value={formData.amountEth}
                  onChange={(e) => setFormData({ ...formData, amountEth: e.target.value })}
                />
              </div>

              <div className="col-md-4">
                <label className="form-label small fw-semibold">Ghi chú</label>
                <input
                  type="text"
                  className="form-control form-control-sm rounded-1"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                />
              </div>
            </div>

            <div className="mt-3 d-flex justify-content-end gap-2">
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm rounded-1 px-3"
                onClick={() => setShowCreateForm(false)}
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn btn-dark btn-sm rounded-1 px-4"
              >
                {submitting ? 'Đang tạo...' : 'Lưu hóa đơn'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Extend Due Date Modal */}
      {extendingInvoice && (
        <div
          className="modal d-block"
          tabIndex="-1"
          style={{ backgroundColor: 'rgba(0,0,0,0.45)', zIndex: 1055 }}
        >
          <div className="modal-dialog modal-dialog-centered modal-sm">
            <div className="modal-content rounded-1">
              <form onSubmit={handleExtendDueDate}>
                <div className="modal-header py-2 px-3">
                  <h6 className="modal-title fw-bold mb-0">Gia Hạn Hạn Đóng</h6>
                  <button
                    type="button"
                    className="btn-close"
                    onClick={() => setExtendingInvoice(null)}
                  />
                </div>
                <div className="modal-body small">
                  <div className="mb-2">
                    Hóa đơn: <code>{extendingInvoice.invoiceCode}</code>
                  </div>
                  <label className="form-label fw-semibold">Chọn hạn đóng mới *</label>
                  <input
                    type="date"
                    className="form-control form-control-sm rounded-1"
                    required
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                  />
                </div>
                <div className="modal-footer py-2 px-3">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm rounded-1"
                    onClick={() => setExtendingInvoice(null)}
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(actionLoadingCode)}
                    className="btn btn-dark btn-sm rounded-1"
                  >
                    Xác nhận gia hạn
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Invoice Table */}
      <div className="card border rounded-1 bg-white">
        <div className="p-3 border-bottom d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div className="fw-semibold small text-uppercase text-secondary">
            Danh Sách Hóa Đơn Học Phí
          </div>
          <div className="btn-group btn-group-sm">
            {[
              { id: '', label: 'Tất cả' },
              { id: 'UNPAID', label: 'Chưa đóng' },
              { id: 'PAID', label: 'Đã đóng' },
              { id: 'CANCELLED', label: 'Đã hủy' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => handleFilterChange(f.id)}
                className={`btn ${
                  statusFilter === f.id ? 'btn-dark' : 'btn-outline-secondary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="table-responsive">
          <table className="table table-hover align-middle mb-0 small">
            <thead className="table-light">
              <tr>
                <th>Mã hóa đơn</th>
                <th>Học sinh</th>
                <th>Khoản thu / Kỳ</th>
                <th>Số tiền</th>
                <th>Hạn đóng</th>
                <th>Trạng thái</th>
                <th>Bằng chứng Blockchain</th>
                <th className="text-end">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" className="text-center py-4 text-secondary">
                    Đang tải danh sách hóa đơn...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center py-4 text-secondary">
                    Chưa có hóa đơn học phí nào. Bấm &quot;+ Tạo hóa đơn học phí&quot; để bắt đầu.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr
                    key={inv.invoiceCode}
                    className={
                      inv.overdueInfo?.overdueLevel >= 3 ? 'table-danger' : ''
                    }
                  >
                    <td>
                      <code className="fw-semibold text-dark">{inv.invoiceCode}</code>
                    </td>
                    <td>
                      <div className="fw-semibold">{inv.student?.studentName}</div>
                      <div className="text-secondary" style={{ fontSize: '12px' }}>
                        {inv.studentId}
                        {inv.class ? ` • ${inv.class.className}` : ''}
                      </div>
                    </td>
                    <td>
                      <div>{inv.title}</div>
                      <span className="badge text-bg-light border fw-normal">
                        {inv.semester}
                      </span>
                    </td>
                    <td>
                      <div className="fw-semibold">{formatVnd(inv.amountVnd)}</div>
                      <div className="text-primary fw-semibold" style={{ fontSize: '12px' }}>
                        {inv.amountEth} ETH
                      </div>
                    </td>
                    <td>
                      <div>{new Date(inv.dueDate).toLocaleDateString('vi-VN')}</div>
                      {inv.overdueInfo?.isOverdue && (
                        <div className="text-danger fw-semibold" style={{ fontSize: '11px' }}>
                          Quá hạn {inv.overdueInfo.overdueDays} ngày
                        </div>
                      )}
                    </td>
                    <td>{renderStatusBadge(inv)}</td>
                    <td>
                      {inv.txHash ? (
                        <div>
                          {blockchainConfig?.explorerBaseUrl ? (
                            <a
                              href={`${blockchainConfig.explorerBaseUrl}/tx/${inv.txHash}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-decoration-none font-monospace"
                              style={{ fontSize: '12px' }}
                            >
                              {shortenHash(inv.txHash)} ↗
                            </a>
                          ) : (
                            <code style={{ fontSize: '12px' }}>
                              {shortenHash(inv.txHash)}
                            </code>
                          )}
                          <div className="text-secondary" style={{ fontSize: '11px' }}>
                            Ví: {shortenAddress(inv.payerWallet)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-secondary">—</span>
                      )}
                    </td>
                    <td className="text-end">
                      <div className="d-flex justify-content-end gap-1 flex-wrap">
                        <Link
                          href={`/verify?q=${encodeURIComponent(inv.invoiceCode)}`}
                          className="btn btn-outline-dark btn-sm rounded-1"
                          style={{ fontSize: '12px' }}
                        >
                          Xác minh
                        </Link>
                        {inv.status === 'UNPAID' && (
                          <button
                            type="button"
                            onClick={() => openExtendModal(inv)}
                            className="btn btn-outline-primary btn-sm rounded-1"
                            style={{ fontSize: '12px' }}
                          >
                            Gia hạn
                          </button>
                        )}
                        {inv.status !== 'PAID' && (
                          <button
                            type="button"
                            onClick={() => handleDelete(inv.invoiceCode)}
                            className="btn btn-outline-danger btn-sm rounded-1"
                            style={{ fontSize: '12px' }}
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default TuitionManagementView;
