const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true
  },
  booking: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Booking",
    default: null
  },
  order: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Order",
    default: null
  },
  type: {
    type: String,
    enum: ["booking_created", "booking_confirmed", "booking_rejected", "booking_completed", "booking_cancelled", "order_created", "order_processing", "order_ready", "order_completed", "order_cancelled"],
    required: true
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120
  },
  message: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500
  },
  readAt: {
    type: Date,
    default: null
  }
}, { timestamps: true });

notificationSchema.index({ customer: 1, createdAt: -1 });
notificationSchema.index({ customer: 1, readAt: 1 });

module.exports = mongoose.model("Notification", notificationSchema);
