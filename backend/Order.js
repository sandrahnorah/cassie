const mongoose = require("mongoose");

const orderSchema = new mongoose.Schema({
  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  customerName: { type: String, required: true },
  customerPhone: { type: String, required: true },
  items: [{
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true
    },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true, min: 0 }
  }],
  total: { type: Number, required: true, min: 0 },
  currency: {
    type: String,
    enum: ["KES"],
    default: "KES",
    required: true
  },
  fulfillmentMethod: {
    type: String,
    enum: ["delivery", "collection"],
    required: true,
    default: "delivery"
  },
  deliveryAddress: {
    county: { type: String, trim: true, maxlength: 100 },
    town: { type: String, trim: true, maxlength: 100 },
    area: { type: String, trim: true, maxlength: 150 },
    building: { type: String, trim: true, maxlength: 150 },
    instructions: { type: String, trim: true, maxlength: 500 }
  },
  deliveryFee: {
    type: Number,
    default: 0,
    min: 0
  },
  status: {
    type: String,
    enum: ["pending", "processing", "ready", "completed", "cancelled"],
    default: "pending"
  },
  paymentStatus: {
    type: String,
    enum: ["pending", "paid", "failed", "refunded"],
    default: "pending"
  },
  paymentProvider: {
    type: String,
    default: null
  },
  paymentPhone: {
    type: String,
    default: null
  },
  paymentCheckoutRequestId: {
    type: String,
    default: null,
    index: true
  },
  paymentRequestAt: {
    type: Date,
    default: null
  },
  paymentMerchantRequestId: {
    type: String,
    default: null
  },
  mpesaReceiptNumber: {
    type: String,
    default: null
  },
  paymentResultCode: {
    type: Number,
    default: null
  },
  paymentResultDescription: {
    type: String,
    default: null,
    maxlength: 500
  },
  paymentTransactionDate: {
    type: String,
    default: null
  }
}, { timestamps: true });

orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("Order", orderSchema);
