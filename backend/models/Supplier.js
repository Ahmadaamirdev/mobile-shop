const mongoose = require('mongoose');

const validateIDCard = (val) => {
  if (!val || val.trim() === '') return true;
  return val.replace(/\D/g, '').length === 13;
};

const validatePhone11 = (val) => {
  if (!val || val.trim() === '') return true;
  return /^\d{11}$/.test(val.trim());
};

const supplierSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Supplier name is required'],
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator: validatePhone11,
        message: 'Supplier phone number must contain exactly 11 digits',
      },
    },
    idCard: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator: validateIDCard,
        message: 'Supplier ID card number must contain exactly 13 digits',
      },
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    idCardFront: {
      type: String,
      default: '',
    },
    idCardBack: {
      type: String,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

supplierSchema.index({ name: 1 });
supplierSchema.index({ phone: 1 });

module.exports = mongoose.model('Supplier', supplierSchema);
