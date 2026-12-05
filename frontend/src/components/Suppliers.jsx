import React, { useState, useEffect, useCallback } from 'react';
import {
  getSuppliers,
  createSupplier,
  updateSupplier,
  deleteSupplier,
} from '../services/api';
import {
  Users,
  Plus,
  Search,
  Eye,
  Edit3,
  Trash2,
  Phone,
  MapPin,
  CreditCard,
  Check,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import DetailModal from './DetailModal';

const formatCurrency = (val) => `PKR ${Number(val || 0).toLocaleString()}`;

const emptyForm = {
  name: '',
  phone: '',
  idCard: '',
  address: '',
  notes: '',
};

const Suppliers = ({ isActive, setAlert }) => {
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [formData, setFormData] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [detailSupplier, setDetailSupplier] = useState(null);
  const [viewingImage, setViewingImage] = useState(null);

  const fetchSuppliers = useCallback(
    async (force = false) => {
      setLoading(true);
      try {
        const res = await getSuppliers({}, force);
        if (res.data?.data) {
          setSuppliers(res.data.data);
        }
      } catch (err) {
        if (setAlert) {
          setAlert({
            type: 'error',
            message: err.response?.data?.message || 'Error loading suppliers.',
          });
        }
      } finally {
        setLoading(false);
      }
    },
    [setAlert]
  );

  useEffect(() => {
    fetchSuppliers();
  }, [fetchSuppliers]);

  useEffect(() => {
    if (isActive) {
      fetchSuppliers(false);
    }
  }, [isActive, fetchSuppliers]);

  useEffect(() => {
    const handleSync = () => fetchSuppliers(true);
    window.addEventListener('unity-data-updated', handleSync);
    return () => window.removeEventListener('unity-data-updated', handleSync);
  }, [fetchSuppliers]);

  const filteredSuppliers = suppliers.filter((s) => {
    if (!search.trim()) return true;
    const term = search.trim().toLowerCase();
    return (
      s.name?.toLowerCase().includes(term) ||
      s.phone?.toLowerCase().includes(term) ||
      s.idCard?.toLowerCase().includes(term) ||
      s.address?.toLowerCase().includes(term)
    );
  });

  const openCreateForm = () => {
    setEditingSupplier(null);
    setFormData(emptyForm);
    setShowForm((prev) => (editingSupplier ? true : !prev));
  };

  const openEditForm = (supplier) => {
    setEditingSupplier(supplier);
    setFormData({
      name: supplier.name || '',
      phone: supplier.phone || '',
      idCard: supplier.idCard || '',
      address: supplier.address || '',
      notes: supplier.notes || '',
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (!formData.name.trim()) {
      setAlert({ type: 'error', message: 'Supplier name is required.' });
      return;
    }
    if (formData.phone.trim() && !/^\d{11}$/.test(formData.phone.trim())) {
      setAlert({ type: 'error', message: 'Phone number must contain exactly 11 digits.' });
      return;
    }
    const idDigits = formData.idCard.replace(/\D/g, '');
    if (idDigits.length > 0 && idDigits.length !== 13) {
      setAlert({ type: 'error', message: 'ID card number must contain exactly 13 digits.' });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: formData.name.trim(),
        phone: formData.phone.trim(),
        idCard: idDigits,
        address: formData.address.trim(),
        notes: formData.notes.trim(),
      };

      if (editingSupplier) {
        const res = await updateSupplier(editingSupplier._id, payload);
        setAlert({ type: 'success', message: res.data?.message || 'Supplier updated.' });
      } else {
        const res = await createSupplier(payload);
        setAlert({ type: 'success', message: res.data?.message || 'Supplier added.' });
      }
      setShowForm(false);
      setEditingSupplier(null);
      setFormData(emptyForm);
      fetchSuppliers(true);
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.message || 'Failed to save supplier.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (supplier) => {
    if (!window.confirm(`Delete supplier "${supplier.name}" from the Suppliers directory?`)) return;
    try {
      await deleteSupplier(supplier._id);
      setAlert({ type: 'success', message: `Deleted "${supplier.name}".` });
      if (detailSupplier?._id === supplier._id) setDetailSupplier(null);
      fetchSuppliers(true);
    } catch (err) {
      setAlert({
        type: 'error',
        message: err.response?.data?.message || 'Failed to delete supplier.',
      });
    }
  };

  return (
    <div>
      {/* 1. Header Card */}
      <div className="panel-header-card">
        <div className="panel-header-row">
          <div className="panel-header-left">
            <div className="panel-icon-box">
              <Users size={18} />
            </div>
            <div className="panel-header-text">
              <h2>Suppliers Directory</h2>
              <p>Saved supplier contact profiles, ID credentials &amp; purchase history synced with Purchases.</p>
            </div>
          </div>

          <button type="button" className="btn-primary" onClick={openCreateForm}>
            <Plus size={15} />
            <span>{showForm && !editingSupplier ? 'Close Form' : 'Add Supplier'}</span>
          </button>
        </div>

        {!showForm && (
          <div className="panel-toolbar-row">
            <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', fontWeight: 500 }}>
              Showing <strong>{filteredSuppliers.length}</strong>{' '}
              {filteredSuppliers.length === 1 ? 'supplier' : 'suppliers'}
            </div>

            <div className="panel-search-box">
              <Search size={14} className="search-icon" />
              <input
                type="text"
                placeholder="Search supplier name, phone, ID card, address..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. Collapsible Add / Edit Supplier Form */}
      {showForm && (
        <div className="card-form" style={{ marginBottom: '14px' }}>
          <div className="card-form-title" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>{editingSupplier ? `Edit Supplier — ${editingSupplier.name}` : 'Add New Supplier'}</span>
            <button
              type="button"
              className="detail-modal-close"
              onClick={() => {
                setShowForm(false);
                setEditingSupplier(null);
              }}
              aria-label="Close form"
            >
              <X size={16} />
            </button>
          </div>
          <form onSubmit={handleSubmit}>
            <div className="form-grid-3">
              <div className="form-field">
                <label>Supplier Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Al-Madina Distributors"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-field">
                <label>Phone Number (Optional - 11 digits)</label>
                <input
                  type="tel"
                  maxLength={11}
                  placeholder="03001234567"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: e.target.value.replace(/\D/g, '').slice(0, 11) })
                  }
                />
              </div>

              <div className="form-field">
                <label>ID Card / CNIC (Optional - 13 digits)</label>
                <input
                  type="text"
                  maxLength={13}
                  placeholder="13 digits without dashes"
                  value={formData.idCard}
                  onChange={(e) =>
                    setFormData({ ...formData, idCard: e.target.value.replace(/\D/g, '').slice(0, 13) })
                  }
                />
              </div>

              <div className="form-field">
                <label>Address (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Shop #4, Hall Road, Lahore"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                />
              </div>

              <div className="form-field">
                <label>Notes (Optional)</label>
                <input
                  type="text"
                  placeholder="Any supplier note"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                />
              </div>
            </div>

            <div className="card-form-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setShowForm(false);
                  setEditingSupplier(null);
                }}
                disabled={submitting}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={submitting}>
                <Check size={14} />
                <span>{submitting ? 'Saving...' : editingSupplier ? 'Save Changes' : 'Save Supplier'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3. Suppliers Table & Mobile Cards */}
      {!showForm && (
        <div className="table-card">
          <div className="hide-on-mobile desktop-table-container">
            <table className="pro-table">
              <thead>
                <tr>
                  <th style={{ width: '26%' }}>Supplier Name</th>
                  <th style={{ width: '16%' }}>Phone</th>
                  <th style={{ width: '18%' }}>ID Card (CNIC)</th>
                  <th style={{ width: '22%' }}>Purchases Summary</th>
                  <th style={{ width: '18%', textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="5" className="empty-state">Loading suppliers...</td>
                  </tr>
                ) : filteredSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="empty-state">
                      No suppliers saved yet. New suppliers entered in Purchases are saved here automatically.
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((s) => (
                    <tr key={s._id}>
                      <td>
                        <div className="cell-title">{s.name}</div>
                        {s.address && <div className="cell-sub">{s.address}</div>}
                      </td>
                      <td>
                        <span className="cell-mono">{s.phone || '—'}</span>
                      </td>
                      <td>
                        <span className="cell-mono">{s.idCard || '—'}</span>
                      </td>
                      <td>
                        <div className="cell-price">{formatCurrency(s.totalPurchased)}</div>
                        <div className="cell-sub">
                          {s.purchaseCount || 0} {s.purchaseCount === 1 ? 'purchase' : 'purchases'} •{' '}
                          {s.purchasedUnits || 0} {s.purchasedUnits === 1 ? 'unit' : 'units'}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            className="btn-details-toggle"
                            onClick={() => setDetailSupplier(s)}
                            title="View supplier details"
                            aria-label="View supplier details"
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-details-toggle"
                            onClick={() => openEditForm(s)}
                            title="Edit supplier"
                            aria-label="Edit supplier"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            className="action-btn-danger"
                            onClick={() => handleDelete(s)}
                            title="Delete supplier"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="show-on-mobile mobile-card-container">
            {loading ? (
              <div className="empty-state">Loading suppliers...</div>
            ) : filteredSuppliers.length === 0 ? (
              <div className="empty-state">
                No suppliers saved yet. New suppliers entered in Purchases are saved here automatically.
              </div>
            ) : (
              filteredSuppliers.map((s) => (
                <div key={s._id} className="mobile-card">
                  <div className="mobile-card-top">
                    <div>
                      <div className="mobile-card-title">{s.name}</div>
                      <div className="mobile-card-subtitle">{s.address || 'Supplier Profile'}</div>
                    </div>
                    <div className="mobile-card-price" style={{ fontWeight: 700 }}>
                      {formatCurrency(s.totalPurchased)}
                    </div>
                  </div>
                  <div className="mobile-card-meta-grid">
                    <div className="mobile-meta-cell">
                      <div className="mobile-meta-label">Phone</div>
                      <div className="mobile-meta-val">{s.phone || '—'}</div>
                    </div>
                    <div className="mobile-meta-cell">
                      <div className="mobile-meta-label">ID Card</div>
                      <div className="mobile-meta-val">{s.idCard || '—'}</div>
                    </div>
                    <div className="mobile-meta-cell">
                      <div className="mobile-meta-label">Purchases</div>
                      <div className="mobile-meta-val">
                        {s.purchaseCount || 0} ({s.purchasedUnits || 0} units)
                      </div>
                    </div>
                  </div>
                  <div className="mobile-card-actions">
                    <button
                      type="button"
                      className="btn-details-toggle"
                      onClick={() => setDetailSupplier(s)}
                      title="View supplier details"
                      aria-label="View supplier details"
                    >
                      <Eye size={14} />
                      <span className="view-label">Details</span>
                    </button>
                    <button
                      type="button"
                      className="btn-details-toggle"
                      onClick={() => openEditForm(s)}
                      title="Edit supplier"
                      aria-label="Edit supplier"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      type="button"
                      className="action-btn-danger"
                      onClick={() => handleDelete(s)}
                      title="Delete supplier"
                      aria-label="Delete supplier"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 4. Supplier Details Modal */}
      <DetailModal
        isOpen={Boolean(detailSupplier)}
        onClose={() => setDetailSupplier(null)}
        icon={Users}
        title={detailSupplier?.name || 'Supplier Details'}
        subtitle={
          detailSupplier
            ? `${detailSupplier.purchaseCount || 0} purchases • ${formatCurrency(detailSupplier.totalPurchased)}`
            : ''
        }
      >
        {detailSupplier && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="expanded-detail-card">
              <div className="expanded-detail-header">
                <Users size={13} /> Supplier Contact &amp; Credentials
              </div>
              <div className="expanded-info-row">
                <span className="expanded-info-label">
                  <Phone size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} /> Phone:
                </span>
                <span className="expanded-info-val">{detailSupplier.phone || '—'}</span>
              </div>
              <div className="expanded-info-row">
                <span className="expanded-info-label">
                  <CreditCard size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} /> ID Card:
                </span>
                <span className="expanded-info-val">{detailSupplier.idCard || '—'}</span>
              </div>
              <div className="expanded-info-row">
                <span className="expanded-info-label">
                  <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} /> Address:
                </span>
                <span className="expanded-info-val">{detailSupplier.address || '—'}</span>
              </div>
              {detailSupplier.notes && (
                <div className="expanded-info-row">
                  <span className="expanded-info-label">Notes:</span>
                  <span className="expanded-info-val">{detailSupplier.notes}</span>
                </div>
              )}
            </div>

            {(detailSupplier.idCardFront || detailSupplier.idCardBack) && (
              <div className="expanded-detail-card">
                <div className="expanded-detail-header">
                  <ImageIcon size={13} /> Saved ID Card Pictures
                </div>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '6px' }}>
                  {detailSupplier.idCardFront && (
                    <button
                      type="button"
                      className="id-thumb-btn"
                      onClick={() =>
                        setViewingImage({ url: detailSupplier.idCardFront, title: 'ID Card (Front)' })
                      }
                    >
                      <img src={detailSupplier.idCardFront} alt="ID Front" className="id-thumb-img" />
                      <span>Front</span>
                    </button>
                  )}
                  {detailSupplier.idCardBack && (
                    <button
                      type="button"
                      className="id-thumb-btn"
                      onClick={() =>
                        setViewingImage({ url: detailSupplier.idCardBack, title: 'ID Card (Back)' })
                      }
                    >
                      <img src={detailSupplier.idCardBack} alt="ID Back" className="id-thumb-img" />
                      <span>Back</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </DetailModal>

      {/* Lightbox for ID Card image */}
      {viewingImage && (
        <div className="lightbox-overlay" onClick={() => setViewingImage(null)}>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-header">
              <span>{viewingImage.title}</span>
              <button
                type="button"
                className="lightbox-close-btn"
                onClick={() => setViewingImage(null)}
              >
                <X size={18} />
              </button>
            </div>
            <img src={viewingImage.url} alt={viewingImage.title} className="lightbox-image" />
          </div>
        </div>
      )}
    </div>
  );
};

export default Suppliers;
