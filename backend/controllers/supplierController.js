const Supplier = require('../models/Supplier');
const Purchase = require('../models/Purchase');
const LedgerParty = require('../models/LedgerParty');
const LedgerEntry = require('../models/LedgerEntry');
const { uploadCompressedImage } = require('../config/cloudinary');
const { escapeRegex } = require('../utils/validators');

const syncLedgerPartyForSupplier = async ({ name = '', phone = '', address = '', notes = '', previousName = '' }) => {
  const cleanName = String(name || '').trim();
  if (!cleanName || cleanName.toLowerCase() === 'manual inventory entry') return null;

  let party = null;
  if (previousName && previousName.trim()) {
    party = await LedgerParty.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(previousName.trim())}$`, 'i') },
      partyType: 'Supplier',
    });
  }
  if (!party) {
    party = await LedgerParty.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') },
      partyType: 'Supplier',
    });
  }

  if (!party) {
    return LedgerParty.create({
      name: cleanName,
      phone: phone || '',
      partyType: 'Supplier',
      address: address || '',
      notes: notes || '',
    });
  }

  let changed = false;
  if (party.name !== cleanName) {
    party.name = cleanName;
    changed = true;
  }
  if (phone && party.phone !== phone) {
    party.phone = phone;
    changed = true;
  }
  if (address && party.address !== address) {
    party.address = address;
    changed = true;
  }
  if (notes !== undefined && notes !== '' && party.notes !== notes) {
    party.notes = notes;
    changed = true;
  }
  if (changed) await party.save();
  return party;
};

const resolveIdCardImage = async (value, side) => {
  if (!value || typeof value !== 'string' || !value.trim()) return '';
  const trimmed = value.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return uploadCompressedImage(trimmed, `unity_mobile/id_cards/${side}`);
};

// Automatically create or enrich a Supplier profile when a Purchase or Ledger supplier is saved
const upsertSupplierFromPurchase = async ({
  supplierId = '',
  name = '',
  phone = '',
  idCard = '',
  address = '',
  idCardFront = '',
  idCardBack = '',
}) => {
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  const cleanIdCard = String(idCard || '').replace(/\D/g, '');
  const cleanAddress = String(address || '').trim();

  let supplier = null;
  if (supplierId) {
    supplier = await Supplier.findById(supplierId).catch(() => null);
  }

  if (!supplier && cleanName && cleanName.toLowerCase() !== 'manual inventory entry') {
    supplier = await Supplier.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') },
    });
  }

  if (!supplier) {
    if (!cleanName || cleanName.toLowerCase() === 'manual inventory entry') {
      return null;
    }
    supplier = await Supplier.create({
      name: cleanName,
      phone: cleanPhone.length === 11 ? cleanPhone : '',
      idCard: cleanIdCard.length === 13 ? cleanIdCard : '',
      address: cleanAddress,
      idCardFront: idCardFront || '',
      idCardBack: idCardBack || '',
    });
    await syncLedgerPartyForSupplier({
      name: supplier.name,
      phone: supplier.phone,
      address: supplier.address,
    });
    return supplier;
  }

  let changed = false;
  if (!supplier.phone && cleanPhone.length === 11) {
    supplier.phone = cleanPhone;
    changed = true;
  }
  if (!supplier.idCard && cleanIdCard.length === 13) {
    supplier.idCard = cleanIdCard;
    changed = true;
  }
  if (!supplier.address && cleanAddress) {
    supplier.address = cleanAddress;
    changed = true;
  }
  if (!supplier.idCardFront && idCardFront) {
    supplier.idCardFront = idCardFront;
    changed = true;
  }
  if (!supplier.idCardBack && idCardBack) {
    supplier.idCardBack = idCardBack;
    changed = true;
  }
  if (changed) {
    await supplier.save();
  }

  return supplier;
};

exports.upsertSupplierFromPurchase = upsertSupplierFromPurchase;

// @desc    Get all suppliers with live Purchase count & total amount
// @route   GET /api/suppliers
exports.getSuppliers = async (req, res, next) => {
  try {
    const { search = '' } = req.query;
    const query = {};
    if (search.trim()) {
      const escaped = escapeRegex(search.trim());
      query.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } },
        { idCard: { $regex: escaped, $options: 'i' } },
        { address: { $regex: escaped, $options: 'i' } },
      ];
    }

    const [suppliers, purchaseStats] = await Promise.all([
      Supplier.find(query).sort({ createdAt: -1 }).lean(),
      Purchase.aggregate([
        {
          $group: {
            _id: {
              supplierId: '$supplierId',
              nameLower: { $toLower: { $trim: { input: { $ifNull: ['$customerName', ''] } } } },
            },
            count: { $sum: 1 },
            units: { $sum: { $ifNull: ['$quantity', 1] } },
            totalAmount: { $sum: { $ifNull: ['$price', 0] } },
            lastPurchaseAt: { $max: '$createdAt' },
          },
        },
      ]),
    ]);

    const byId = new Map();
    const byName = new Map();
    for (const st of purchaseStats) {
      if (st._id.supplierId) {
        const key = String(st._id.supplierId);
        const prev = byId.get(key) || { count: 0, units: 0, totalAmount: 0, lastPurchaseAt: null };
        byId.set(key, {
          count: prev.count + st.count,
          units: prev.units + st.units,
          totalAmount: prev.totalAmount + st.totalAmount,
          lastPurchaseAt:
            !prev.lastPurchaseAt || (st.lastPurchaseAt && st.lastPurchaseAt > prev.lastPurchaseAt)
              ? st.lastPurchaseAt
              : prev.lastPurchaseAt,
        });
      } else if (st._id.nameLower) {
        const prev = byName.get(st._id.nameLower) || { count: 0, units: 0, totalAmount: 0, lastPurchaseAt: null };
        byName.set(st._id.nameLower, {
          count: prev.count + st.count,
          units: prev.units + st.units,
          totalAmount: prev.totalAmount + st.totalAmount,
          lastPurchaseAt:
            !prev.lastPurchaseAt || (st.lastPurchaseAt && st.lastPurchaseAt > prev.lastPurchaseAt)
              ? st.lastPurchaseAt
              : prev.lastPurchaseAt,
        });
      }
    }

    const enriched = suppliers.map((s) => {
      const idStats = byId.get(String(s._id)) || { count: 0, units: 0, totalAmount: 0, lastPurchaseAt: null };
      const nameStats = byName.get((s.name || '').trim().toLowerCase()) || {
        count: 0,
        units: 0,
        totalAmount: 0,
        lastPurchaseAt: null,
      };
      const lastPurchaseAt =
        idStats.lastPurchaseAt && nameStats.lastPurchaseAt
          ? idStats.lastPurchaseAt > nameStats.lastPurchaseAt
            ? idStats.lastPurchaseAt
            : nameStats.lastPurchaseAt
          : idStats.lastPurchaseAt || nameStats.lastPurchaseAt;

      return {
        ...s,
        purchaseCount: idStats.count + nameStats.count,
        purchasedUnits: idStats.units + nameStats.units,
        totalPurchased: idStats.totalAmount + nameStats.totalAmount,
        lastPurchaseAt,
      };
    });

    return res.status(200).json({
      success: true,
      count: enriched.length,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new Supplier
// @route   POST /api/suppliers
exports.createSupplier = async (req, res, next) => {
  try {
    const {
      name = '',
      phone = '',
      idCard = '',
      address = '',
      notes = '',
      idCardFront = '',
      idCardBack = '',
    } = req.body || {};

    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Supplier name is required.' });
    }

    const cleanedPhone = phone ? String(phone).replace(/\D/g, '') : '';
    if (phone && String(phone).trim() && cleanedPhone.length !== 11) {
      return res.status(400).json({
        success: false,
        message: 'Phone number must contain exactly 11 digits when provided.',
      });
    }

    const cleanedId = idCard ? String(idCard).replace(/\D/g, '') : '';
    if (idCard && String(idCard).trim() && cleanedId.length !== 13) {
      return res.status(400).json({
        success: false,
        message: 'ID card number must contain exactly 13 digits when provided.',
      });
    }

    const existing = await Supplier.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') },
    });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Supplier "${existing.name}" already exists.`,
      });
    }

    const [frontUrl, backUrl] = await Promise.all([
      resolveIdCardImage(idCardFront, 'front'),
      resolveIdCardImage(idCardBack, 'back'),
    ]);

    const supplier = await Supplier.create({
      name: cleanName,
      phone: cleanedPhone,
      idCard: cleanedId,
      address: String(address || '').trim(),
      notes: String(notes || '').trim(),
      idCardFront: frontUrl,
      idCardBack: backUrl,
    });

    await syncLedgerPartyForSupplier({
      name: supplier.name,
      phone: supplier.phone,
      address: supplier.address,
      notes: supplier.notes,
    });

    return res.status(201).json({
      success: true,
      data: supplier,
      message: `Supplier "${supplier.name}" added successfully.`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update an existing Supplier
// @route   PUT /api/suppliers/:id
exports.updateSupplier = async (req, res, next) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found.' });
    }

    const previousName = supplier.name;
    const { name, phone, idCard, address, notes, idCardFront, idCardBack } = req.body || {};

    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (!cleanName) {
        return res.status(400).json({ success: false, message: 'Supplier name is required.' });
      }
      const dup = await Supplier.findOne({
        _id: { $ne: supplier._id },
        name: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') },
      });
      if (dup) {
        return res.status(409).json({
          success: false,
          message: `Another supplier named "${dup.name}" already exists.`,
        });
      }
      supplier.name = cleanName;
    }

    if (phone !== undefined) {
      const cleanedPhone = phone ? String(phone).replace(/\D/g, '') : '';
      if (phone && String(phone).trim() && cleanedPhone.length !== 11) {
        return res.status(400).json({
          success: false,
          message: 'Phone number must contain exactly 11 digits when provided.',
        });
      }
      supplier.phone = cleanedPhone;
    }

    if (idCard !== undefined) {
      const cleanedId = idCard ? String(idCard).replace(/\D/g, '') : '';
      if (idCard && String(idCard).trim() && cleanedId.length !== 13) {
        return res.status(400).json({
          success: false,
          message: 'ID card number must contain exactly 13 digits when provided.',
        });
      }
      supplier.idCard = cleanedId;
    }

    if (address !== undefined) supplier.address = String(address || '').trim();
    if (notes !== undefined) supplier.notes = String(notes || '').trim();
    if (idCardFront !== undefined) {
      supplier.idCardFront = await resolveIdCardImage(idCardFront, 'front');
    }
    if (idCardBack !== undefined) {
      supplier.idCardBack = await resolveIdCardImage(idCardBack, 'back');
    }

    await supplier.save();

    await syncLedgerPartyForSupplier({
      name: supplier.name,
      phone: supplier.phone,
      address: supplier.address,
      notes: supplier.notes,
      previousName,
    });

    return res.status(200).json({
      success: true,
      data: supplier,
      message: `Supplier "${supplier.name}" updated.`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a Supplier
// @route   DELETE /api/suppliers/:id
exports.deleteSupplier = async (req, res, next) => {
  try {
    const supplier = await Supplier.findByIdAndDelete(req.params.id);
    if (!supplier) {
      return res.status(404).json({ success: false, message: 'Supplier not found.' });
    }
    const party = await LedgerParty.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(supplier.name)}$`, 'i') },
      partyType: 'Supplier',
    });
    if (party && (Number(party.balance) || 0) === 0) {
      await LedgerEntry.deleteMany({ partyId: party._id });
      await LedgerParty.findByIdAndDelete(party._id);
    }
    return res.status(200).json({
      success: true,
      message: `Supplier "${supplier.name}" deleted.`,
    });
  } catch (error) {
    next(error);
  }
};
