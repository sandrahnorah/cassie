const mongoose = require("mongoose");

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, default: "", trim: true, maxlength: 2000 },
  category: {
    type: String,
    required: true,
    trim: true,
    enum: ["Hair", "Wigs", "Skincare", "Cosmetics", "Accessories", "Other"]
  },
  price: { type: Number, required: true, min: 0 },
  stock: { type: Number, required: true, min: 0, default: 0 },
  imageUrl: { type: String, default: "", trim: true, maxlength: 1000 },
  images: {
    type: [{
      url: { type: String, required: true, trim: true, maxlength: 2000 },
      publicId: { type: String, default: "", trim: true, maxlength: 255 },
      format: { type: String, default: "", trim: true, maxlength: 20 },
      bytes: { type: Number, default: 0, min: 0 }
    }],
    default: []
  },
  videoUrl: { type: String, default: "", trim: true, maxlength: 2000 },
  videoPublicId: { type: String, default: "", trim: true, maxlength: 255 },
  videoFormat: { type: String, default: "", trim: true, maxlength: 20 },
  videoDuration: { type: Number, default: 0, min: 0 },
  videoBytes: { type: Number, default: 0, min: 0 },
  active: { type: Boolean, default: true }
}, { timestamps: true });

productSchema.index({ active: 1, category: 1, createdAt: -1 });

module.exports = mongoose.model("Product", productSchema);
