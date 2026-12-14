require("dotenv").config();

const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const fs = require("fs");
const os = require("os");
const crypto = require("crypto");
const multer = require("multer");
const cloudinary = require("cloudinary").v2;

const User = require("./User");
const Booking = require("./Booking");
const Notification = require("./Notification");
const Product = require("./Product");
const Order = require("./Order");

async function createCustomerNotification({ customer, booking, order, type, title, message }) {
  if (!customer) return null;

  try {
    return await Notification.create({
      customer,
      booking: booking || null,
      order: order || null,
      type,
      title,
      message
    });
  } catch (error) {
    console.error("Notification creation failed:", error.message);
    return null;
  }
}


const app = express();

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Explicit frontend origin allowlist.
// Set FRONTEND_URLS in Render as comma-separated origins.
const allowedFrontendOrigins = new Set(
  (process.env.FRONTEND_URLS || "")
    .split(",")
    .map(value => value.trim().replace(/\/$/, ""))
    .filter(Boolean)
);

app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);

    const localDevelopment =
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

    callback(null, localDevelopment || allowedFrontendOrigins.has(origin));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  maxAge: 86400
}));

app.use(express.json({ limit: "20kb" }));

app.use(express.static(path.join(__dirname, "../frontend")));


app.use("/api/auth", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false
}));

function createToken(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role
  };
}

async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ")
      ? header.slice(7)
      : null;

    if (!token) {
      return res.status(401).json({ message: "Please login first." });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id);

    if (!user || !user.active) {
      return res.status(401).json({ message: "Account unavailable." });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired session." });
  }
}

function ownerOnly(req, res, next) {
  if (req.user.role !== "owner") {
    return res.status(403).json({ message: "Owner access required." });
  }
  next();
}

app.get("/api/health", (req, res) => {
  res.json({
    status: "online",
    application: "Cassie's Spa",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected"
  });
});


// SHOP API: CUSTOMER PRODUCT CATALOGUE
app.get("/api/products", async (req, res) => {
  try {
    const products = await Product.find({ active: true, stock: { $gt: 0 } })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.json({ products });
  } catch (error) {
    console.error("Product catalogue error:", error);
    res.status(500).json({ message: "Could not load products." });
  }
});


cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename(req, file, callback) {
      callback(null, "cassies-spa-image-" + crypto.randomUUID());
    }
  }),
  limits: {
    fileSize: 8 * 1024 * 1024,
    files: 8
  },
  fileFilter(req, file, callback) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif"
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(new Error("Use JPG, PNG, WebP or AVIF images."));
    }

    callback(null, true);
  }
});

function handleImageUpload(req, res, next) {
  imageUpload.array("images", 8)(req, res, error => {
    if (!error) return next();

    const tooLarge = error instanceof multer.MulterError &&
      error.code === "LIMIT_FILE_SIZE";

    return res.status(tooLarge ? 413 : 400).json({
      message: tooLarge
        ? "Each image must be 8 MB or smaller."
        : error.message || "Could not receive product images."
    });
  });
}

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename(req, file, callback) {
      callback(null, "cassies-spa-" + crypto.randomUUID());
    }
  }),
  limits: {
    fileSize: 100 * 1024 * 1024,
    files: 1
  },
  fileFilter(req, file, callback) {
    const allowedTypes = [
      "video/mp4",
      "video/webm",
      "video/quicktime",
      "video/x-m4v"
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(new Error("Unsupported video format. Use MP4, WebM or MOV."));
    }

    callback(null, true);
  }
});

function handleVideoUpload(req, res, next) {
  videoUpload.single("video")(req, res, error => {
    if (!error) return next();

    const tooLarge = error instanceof multer.MulterError &&
      error.code === "LIMIT_FILE_SIZE";

    return res.status(tooLarge ? 413 : 400).json({
      message: tooLarge
        ? "Video exceeds the 100 MB upload limit."
        : error.message || "Could not receive video."
    });
  });
}


app.post(
  "/api/owner/products/:id/video",
  authenticate,
  ownerOnly,
  handleVideoUpload,
  async (req, res) => {
    let uploadedPublicId = null;

    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Invalid product ID." });
      }

      if (!process.env.CLOUDINARY_CLOUD_NAME ||
          !process.env.CLOUDINARY_API_KEY ||
          !process.env.CLOUDINARY_API_SECRET) {
        return res.status(503).json({
          message: "Cloudinary is not configured on the server yet."
        });
      }

      if (!req.file) {
        return res.status(400).json({ message: "Select a video file first." });
      }

      const product = await Product.findById(req.params.id);

      if (!product) {
        return res.status(404).json({ message: "Product not found." });
      }

      const previousPublicId = product.videoPublicId;

      const result = await cloudinary.uploader.upload_large(req.file.path, {
        resource_type: "video",
        folder: "cassies-spa/products",
        chunk_size: 6000000,
        use_filename: false,
        unique_filename: true
      });

      uploadedPublicId = result.public_id;

      product.videoUrl = result.secure_url;
      product.videoPublicId = result.public_id;
      product.videoFormat = result.format || "";
      product.videoDuration = Number(result.duration || 0);
      product.videoBytes = Number(result.bytes || 0);

      await product.save();

      uploadedPublicId = null;

      if (previousPublicId && previousPublicId !== result.public_id) {
        try {
          await cloudinary.uploader.destroy(previousPublicId, {
            resource_type: "video",
            invalidate: true
          });
        } catch (deleteError) {
          console.error("Previous video cleanup failed:", deleteError.message);
        }
      }

      res.json({
        message: "Product video uploaded successfully.",
        product
      });
    } catch (error) {
      if (uploadedPublicId) {
        try {
          await cloudinary.uploader.destroy(uploadedPublicId, {
            resource_type: "video",
            invalidate: true
          });
        } catch (cleanupError) {
          console.error("Video rollback failed:", cleanupError.message);
        }
      }

      console.error("Product video upload failed:", error.message);
      res.status(500).json({ message: "Could not upload product video." });
    } finally {
      if (req.file) {
        fs.promises.unlink(req.file.path).catch(() => {});
      }
    }
  }
);

// SHOP API: OWNER PRODUCT IMAGE GALLERY
app.post(
  "/api/owner/products/:id/images",
  authenticate,
  ownerOnly,
  handleImageUpload,
  async (req, res) => {
    const uploadedPublicIds = [];

    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Invalid product ID." });
      }

      if (!process.env.CLOUDINARY_CLOUD_NAME ||
          !process.env.CLOUDINARY_API_KEY ||
          !process.env.CLOUDINARY_API_SECRET) {
        return res.status(503).json({
          message: "Cloudinary is not configured on the server yet."
        });
      }

      if (!req.files || !req.files.length) {
        return res.status(400).json({ message: "Select at least one image." });
      }

      const product = await Product.findById(req.params.id);

      if (!product) {
        return res.status(404).json({ message: "Product not found." });
      }

      if ((product.images || []).length + req.files.length > 8) {
        return res.status(400).json({
          message: "A product can have a maximum of eight images."
        });
      }

      const uploadedImages = [];

      for (const file of req.files) {
        const result = await cloudinary.uploader.upload(file.path, {
          resource_type: "image",
          folder: "cassies-spa/products",
          use_filename: false,
          unique_filename: true
        });

        uploadedPublicIds.push(result.public_id);

        uploadedImages.push({
          url: result.secure_url,
          publicId: result.public_id,
          format: result.format || "",
          bytes: Number(result.bytes || 0)
        });
      }

      product.images = [...(product.images || []), ...uploadedImages];

      if (!product.imageUrl && uploadedImages.length) {
        product.imageUrl = uploadedImages[0].url;
      }

      await product.save();

      res.json({
        message: "Product images uploaded successfully.",
        product
      });
    } catch (error) {
      for (const publicId of uploadedPublicIds) {
        try {
          await cloudinary.uploader.destroy(publicId, {
            resource_type: "image",
            invalidate: true
          });
        } catch (cleanupError) {
          console.error("Image rollback failed:", cleanupError.message);
        }
      }

      console.error("Product image upload failed:", error.message);
      res.status(500).json({ message: "Could not upload product images." });
    } finally {
      for (const file of req.files || []) {
        fs.promises.unlink(file.path).catch(() => {});
      }
    }
  }
);

// SHOP API: OWNER PRODUCT MANAGEMENT
app.get("/api/owner/products", authenticate, ownerOnly, async (req, res) => {
  try {
    const products = await Product.find().sort({ createdAt: -1 }).limit(500).lean();
    res.json({ products });
  } catch (error) {
    console.error("Owner product list error:", error);
    res.status(500).json({ message: "Could not load products." });
  }
});

app.post("/api/owner/products", authenticate, ownerOnly, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const description = String(req.body.description || "").trim();
    const category = String(req.body.category || "").trim();
    const price = Number(req.body.price);
    const stock = Number(req.body.stock);
    const imageUrl = String(req.body.imageUrl || "").trim();

    const categories = ["Hair", "Wigs", "Skincare", "Cosmetics", "Accessories", "Other"];

    if (!name || name.length > 120 || !categories.includes(category)) {
      return res.status(400).json({ message: "Enter a product name and valid category." });
    }

    if (!Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
      return res.status(400).json({ message: "Enter a valid price and whole-number stock quantity." });
    }

    if (description.length > 2000 || imageUrl.length > 1000) {
      return res.status(400).json({ message: "Product details are too long." });
    }

    if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
      return res.status(400).json({ message: "Product image must use a secure HTTPS URL." });
    }

    const product = await Product.create({
      name, description, category, price, stock, imageUrl
    });

    res.status(201).json({ message: "Product created.", product });
  } catch (error) {
    console.error("Product creation error:", error);
    res.status(500).json({ message: "Could not create product." });
  }
});

app.patch("/api/owner/products/:id", authenticate, ownerOnly, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid product ID." });
    }

    const allowed = ["name", "description", "category", "price", "stock", "imageUrl", "active"];
    const updates = {};

    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body, key)) {
        updates[key] = req.body[key];
      }
    }

    if (updates.name !== undefined) {
      updates.name = String(updates.name).trim();
      if (!updates.name || updates.name.length > 120) {
        return res.status(400).json({ message: "Invalid product name." });
      }
    }

    if (updates.description !== undefined) {
      updates.description = String(updates.description).trim();
      if (updates.description.length > 2000) {
        return res.status(400).json({ message: "Description is too long." });
      }
    }

    if (updates.category !== undefined &&
        !["Hair", "Wigs", "Skincare", "Cosmetics", "Accessories", "Other"].includes(updates.category)) {
      return res.status(400).json({ message: "Invalid product category." });
    }

    if (updates.price !== undefined &&
        (!Number.isFinite(Number(updates.price)) || Number(updates.price) < 0)) {
      return res.status(400).json({ message: "Invalid product price." });
    }

    if (updates.stock !== undefined &&
        (!Number.isInteger(Number(updates.stock)) || Number(updates.stock) < 0)) {
      return res.status(400).json({ message: "Stock must be a non-negative whole number." });
    }

    if (updates.imageUrl !== undefined) {
      updates.imageUrl = String(updates.imageUrl).trim();
      if (updates.imageUrl.length > 1000 ||
          (updates.imageUrl && !/^https:\/\//i.test(updates.imageUrl))) {
        return res.status(400).json({ message: "Invalid secure image URL." });
      }
    }

    if (updates.active !== undefined && typeof updates.active !== "boolean") {
      return res.status(400).json({ message: "Invalid availability value." });
    }

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!product) return res.status(404).json({ message: "Product not found." });

    res.json({ message: "Product updated.", product });
  } catch (error) {
    console.error("Product update error:", error);
    res.status(500).json({ message: "Could not update product." });
  }
});

app.delete("/api/owner/products/:id", authenticate, ownerOnly, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid product ID." });
    }

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { $set: { active: false } },
      { new: true }
    );

    if (!product) return res.status(404).json({ message: "Product not found." });

    res.json({ message: "Product removed from the shop." });
  } catch (error) {
    console.error("Product removal error:", error);
    res.status(500).json({ message: "Could not remove product." });
  }
});


// =====================================================
// DARAJA MPESA PAYMENT INTEGRATION
// =====================================================

function normalizeDarajaPhone(value) {
  let phone = String(value || "").replace(/\D/g, "");

  if (phone.startsWith("0")) {
    phone = "254" + phone.slice(1);
  }

  if (!/^254[17]\d{8}$/.test(phone)) {
    throw new Error("Enter a valid Kenyan Safaricom number, e.g. 07XXXXXXXX.");
  }

  return phone;
}

function darajaTimestamp() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date());

  const values = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  return values.year + values.month + values.day +
    values.hour + values.minute + values.second;
}

function darajaBaseUrl() {
  const environment = String(process.env.DARAJA_ENV || "sandbox").toLowerCase();

  if (environment === "sandbox") return "https://sandbox.safaricom.co.ke";
  if (environment === "production") return "https://api.safaricom.co.ke";

  throw new Error("DARAJA_ENV must be sandbox or production.");
}

function requireDarajaConfig() {
  const transactionType =
    process.env.DARAJA_TRANSACTION_TYPE || "CustomerBuyGoodsOnline";

  if (!["CustomerBuyGoodsOnline", "CustomerPayBillOnline"].includes(transactionType)) {
    throw new Error("DARAJA_TRANSACTION_TYPE must be CustomerBuyGoodsOnline or CustomerPayBillOnline.");
  }

  const required = [
    "DARAJA_CONSUMER_KEY",
    "DARAJA_CONSUMER_SECRET",
    "DARAJA_SHORTCODE",
    "DARAJA_PASSKEY",
    "DARAJA_CALLBACK_URL"
  ];

  if (transactionType === "CustomerBuyGoodsOnline") {
    required.push("DARAJA_TILL_NUMBER");
  }

  const missing = required.filter(key => !process.env[key]);

  if (missing.length) {
    throw new Error("Daraja configuration is incomplete. Missing: " + missing.join(", "));
  }

  if (!/^https:\/\/.+/i.test(process.env.DARAJA_CALLBACK_URL)) {
    throw new Error("DARAJA_CALLBACK_URL must be a publicly reachable HTTPS URL.");
  }
}

async function readDarajaJson(response, operation) {
  const raw = await response.text();

  if (!raw.trim()) {
    console.error(operation + " returned an empty response. HTTP:", response.status);
    throw new Error(
      operation + " returned an empty response from Safaricom (HTTP " +
      response.status + ")."
    );
  }

  try {
    return JSON.parse(raw);
  } catch {
    console.error(
      operation + " returned invalid JSON. HTTP:",
      response.status,
      "Response:",
      raw.slice(0, 1000)
    );

    throw new Error(
      operation + " returned an invalid response from Safaricom (HTTP " +
      response.status + ")."
    );
  }
}

async function getDarajaAccessToken() {
  requireDarajaConfig();

  const credentials = Buffer.from(
    process.env.DARAJA_CONSUMER_KEY + ":" +
    process.env.DARAJA_CONSUMER_SECRET
  ).toString("base64");

  const response = await fetch(
    darajaBaseUrl() + "/oauth/v1/generate?grant_type=client_credentials",
    {
      headers: {
        Authorization: "Basic " + credentials
      },
      signal: AbortSignal.timeout(20000)
    }
  );

  const data = await readDarajaJson(response, "Daraja authentication");

  if (!response.ok || !data.access_token) {
    throw new Error("Daraja authentication failed. Check sandbox credentials.");
  }

  return data.access_token;
}

// Public Safaricom callback.
// Never trust the initial STK Push response as proof of payment.
app.post("/api/payments/daraja/callback", async (req, res) => {
  try {
    const callback = req.body &&
      req.body.Body &&
      req.body.Body.stkCallback;

    if (!callback || !callback.CheckoutRequestID) {
      return res.status(400).json({ message: "Invalid payment callback." });
    }

    const order = await Order.findOne({
      paymentCheckoutRequestId: callback.CheckoutRequestID
    });

    if (!order || order.paymentStatus === "paid") {
      return res.status(200).json({
        ResultCode: 0,
        ResultDesc: "Callback received."
      });
    }

    // Independently ask Safaricom for the status of this exact STK request.
    const accessToken = await getDarajaAccessToken();
    const timestamp = darajaTimestamp();
    const shortcode = String(process.env.DARAJA_SHORTCODE);

    const password = Buffer.from(
      shortcode + process.env.DARAJA_PASSKEY + timestamp
    ).toString("base64");

    const queryResponse = await fetch(
      darajaBaseUrl() + "/mpesa/stkpushquery/v1/query",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          BusinessShortCode: shortcode,
          Password: password,
          Timestamp: timestamp,
          CheckoutRequestID: order.paymentCheckoutRequestId
        }),
        signal: AbortSignal.timeout(30000)
      }
    );

    const query = await queryResponse.json();

    if (!queryResponse.ok || String(query.ResponseCode) !== "0") {
      console.error("Daraja STK Query could not verify payment:", query);
      return res.status(200).json({
        ResultCode: 0,
        ResultDesc: "Payment verification is pending."
      });
    }

    // Query may be accepted before its final result is available.
    if (query.ResultCode === undefined || query.ResultCode === null) {
      return res.status(200).json({
        ResultCode: 0,
        ResultDesc: "Payment verification is pending."
      });
    }

    const resultCode = Number(query.ResultCode);

    order.paymentResultCode = resultCode;
    order.paymentResultDescription = String(
      query.ResultDesc || "Safaricom payment query completed."
    ).slice(0, 500);

    if (resultCode !== 0) {
      order.paymentStatus = "failed";
      await order.save();

      return res.status(200).json({
        ResultCode: 0,
        ResultDesc: "Payment result recorded."
      });
    }

    const items = callback.CallbackMetadata &&
      Array.isArray(callback.CallbackMetadata.Item)
      ? callback.CallbackMetadata.Item
      : [];

    const metadata = {};
    for (const item of items) metadata[item.Name] = item.Value;

    let callbackPhone = "";
    try {
      callbackPhone = normalizeDarajaPhone(metadata.PhoneNumber);
    } catch {}

    // Match callback details against the original STK request.
    if (
      !order.paymentPhone ||
      !Number.isSafeInteger(Number(order.total)) ||
      Number(order.total) < 1 ||
      String(query.CheckoutRequestID) !== String(order.paymentCheckoutRequestId) ||
      Number(metadata.Amount) !== Number(order.total) ||
      callbackPhone !== order.paymentPhone ||
      !metadata.MpesaReceiptNumber
    ) {
      order.paymentResultDescription =
        "Payment verification failed. Stored order details did not match.";
      await order.save();

      return res.status(200).json({
        ResultCode: 0,
        ResultDesc: "Payment verification pending."
      });
    }

    // Callback metadata is retained as a receipt reference only after
    // Safaricom independently confirms this exact CheckoutRequestID.
    order.paymentStatus = "paid";
    order.mpesaReceiptNumber = metadata.MpesaReceiptNumber
      ? String(metadata.MpesaReceiptNumber).slice(0, 50)
      : null;
    order.paymentTransactionDate = metadata.TransactionDate
      ? String(metadata.TransactionDate)
      : null;
    order.paymentResultDescription =
      "Payment independently verified through Safaricom STK Query.";

    await order.save();

    console.log("Verified M-Pesa payment:", order._id);

    return res.status(200).json({
      ResultCode: 0,
      ResultDesc: "Payment verified."
    });
  } catch (error) {
    console.error("Daraja callback verification error:", error);

    return res.status(500).json({
      message: "Payment verification could not be completed."
    });
  }
});

// Customer checks the status of an existing M-Pesa STK request.
app.post("/api/customer/orders/:id/check-payment", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access required." });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid order ID." });
    }

    const order = await Order.findOne({
      _id: req.params.id,
      customer: req.user._id
    });

    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (order.paymentStatus === "paid") {
      return res.json({
        paymentStatus: "paid",
        message: "Payment has already been confirmed."
      });
    }

    if (!order.paymentCheckoutRequestId) {
      return res.status(400).json({
        message: "No M-Pesa payment request exists for this order."
      });
    }

    const accessToken = await getDarajaAccessToken();
    const timestamp = darajaTimestamp();
    const shortcode = String(process.env.DARAJA_SHORTCODE);
    const password = Buffer.from(
      shortcode + process.env.DARAJA_PASSKEY + timestamp
    ).toString("base64");

    const response = await fetch(
      darajaBaseUrl() + "/mpesa/stkpushquery/v1/query",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          BusinessShortCode: shortcode,
          Password: password,
          Timestamp: timestamp,
          CheckoutRequestID: order.paymentCheckoutRequestId
        }),
        signal: AbortSignal.timeout(30000)
      }
    );

    const result = await response.json();

    if (!response.ok || String(result.ResponseCode) !== "0") {
      return res.status(502).json({
        paymentStatus: "pending",
        message: result.errorMessage ||
          "Safaricom could not retrieve the payment status. Try again shortly."
      });
    }

    if (result.ResultCode === undefined || result.ResultCode === null) {
      return res.json({
        paymentStatus: "pending",
        message: "Payment is still being processed. Check again shortly."
      });
    }

    const code = Number(result.ResultCode);

    order.paymentResultCode = code;
    order.paymentResultDescription = String(
      result.ResultDesc || "Safaricom payment query completed."
    ).slice(0, 500);

    if (code !== 0) {
      order.paymentStatus = "failed";
      await order.save();

      return res.json({
        paymentStatus: "failed",
        message: "Safaricom reports that this payment was not completed."
      });
    }

    // STK Query success alone does not validate callback amount,
    // phone and receipt metadata. Only the verified callback can mark paid.
    const latestOrder = await Order.findById(order._id);

    if (latestOrder && latestOrder.paymentStatus === "paid") {
      return res.json({
        paymentStatus: "paid",
        message: "Payment has been confirmed and verified."
      });
    }

    return res.json({
      paymentStatus: "pending",
      message: "Safaricom reports a successful transaction. Waiting for final payment verification."
    });
  } catch (error) {
    console.error("Payment status check error:", error);
    return res.status(502).json({
      paymentStatus: "pending",
      message: "Could not check payment status. Try again shortly."
    });
  }
});

// Customer requests payment for an existing order.
app.post("/api/customer/orders/:id/pay", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access required." });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid order ID." });
    }

    const order = await Order.findOne({
      _id: req.params.id,
      customer: req.user._id
    });

    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (order.paymentStatus === "paid") {
      return res.status(409).json({ message: "This order has already been paid." });
    }

    if (order.status === "cancelled") {
      return res.status(400).json({ message: "Cancelled orders cannot be paid." });
    }

    const paymentLockAge = order.paymentRequestAt
      ? Date.now() - new Date(order.paymentRequestAt).getTime()
      : 60000;

    if (
      order.paymentStatus === "pending" &&
      order.paymentCheckoutRequestId &&
      paymentLockAge >= 0 &&
      paymentLockAge < 60000
    ) {
      const remainingSeconds = Math.ceil((60000 - paymentLockAge) / 1000);

      return res.status(409).json({
        message: "A payment request is already awaiting a response. Try again in " +
          remainingSeconds + " seconds."
      });
    }

    if (!Number.isSafeInteger(Number(order.total)) || Number(order.total) < 1) {
      return res.status(400).json({
        message: "M-Pesa STK Push requires an order total in whole Kenyan shillings."
      });
    }

    const phone = normalizeDarajaPhone(req.body.phone || req.user.phone);
    const accessToken = await getDarajaAccessToken();
    const timestamp = darajaTimestamp();
    const shortcode = String(process.env.DARAJA_SHORTCODE);
    const password = Buffer.from(
      shortcode + process.env.DARAJA_PASSKEY + timestamp
    ).toString("base64");

    const transactionType = process.env.DARAJA_TRANSACTION_TYPE || "CustomerBuyGoodsOnline";
    const tillNumber = String(process.env.DARAJA_TILL_NUMBER || "").trim();

    if (!["CustomerBuyGoodsOnline", "CustomerPayBillOnline"].includes(transactionType)) {
      return res.status(500).json({ message: "Invalid M-Pesa transaction type configuration." });
    }

    if (transactionType === "CustomerBuyGoodsOnline" && !tillNumber) {
      return res.status(503).json({ message: "Buy Goods Till number is not configured." });
    }

    const destinationShortcode =
      transactionType === "CustomerBuyGoodsOnline" ? tillNumber : shortcode;

    const payload = {
      BusinessShortCode: shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: transactionType,
      Amount: Number(order.total),
      PartyA: phone,
      PartyB: destinationShortcode,
      PhoneNumber: phone,
      CallBackURL: process.env.DARAJA_CALLBACK_URL,
      AccountReference: "CassiesSpa",
      TransactionDesc: "Spa order payment"
    };

    const response = await fetch(
      darajaBaseUrl() + "/mpesa/stkpush/v1/processrequest",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + accessToken,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000)
      }
    );

    const data = await readDarajaJson(response, "Daraja STK Push");

    if (!response.ok || String(data.ResponseCode) !== "0" ||
        !data.CheckoutRequestID) {
      console.error("Daraja STK request rejected:", data);

      return res.status(502).json({
        message: data.errorMessage || data.ResponseDescription ||
          "Safaricom could not initiate the payment request."
      });
    }

    order.paymentProvider = "mpesa";
    order.paymentPhone = phone;
    order.paymentCheckoutRequestId = data.CheckoutRequestID;
    order.paymentRequestAt = new Date();
    order.paymentMerchantRequestId = data.MerchantRequestID || null;
    order.paymentResultCode = null;
    order.paymentResultDescription = "STK Push sent. Awaiting customer payment.";
    order.paymentStatus = "pending";

    await order.save();

    return res.status(200).json({
      message: "M-Pesa prompt sent. Enter your PIN on your phone to complete payment.",
      checkoutRequestId: data.CheckoutRequestID
    });
  } catch (error) {
    console.error("Daraja payment initiation error:", error);

    return res.status(400).json({
      message: error.message || "Could not initiate M-Pesa payment."
    });
  }
});

// SHOP API: CUSTOMER ORDERS
app.post("/api/customer/orders", authenticate, async (req, res) => {
  if (req.user.role !== "customer") {
    return res.status(403).json({ message: "Customer access required." });
  }

  const fulfillmentMethod = String(req.body.fulfillmentMethod || "").trim();

  if (!["delivery", "collection"].includes(fulfillmentMethod)) {
    return res.status(400).json({
      message: "Choose home delivery or spa collection."
    });
  }

  let deliveryAddress = null;

  if (fulfillmentMethod === "delivery") {
    const raw = req.body.deliveryAddress || {};

    deliveryAddress = {
      county: String(raw.county || "").trim(),
      town: String(raw.town || "").trim(),
      area: String(raw.area || "").trim(),
      building: String(raw.building || "").trim(),
      instructions: String(raw.instructions || "").trim()
    };

    if (!deliveryAddress.county ||
        !deliveryAddress.town ||
        !deliveryAddress.area) {
      return res.status(400).json({
        message: "Enter your county, town and area for home delivery."
      });
    }

    if (
      deliveryAddress.county.length > 100 ||
      deliveryAddress.town.length > 100 ||
      deliveryAddress.area.length > 150 ||
      deliveryAddress.building.length > 150 ||
      deliveryAddress.instructions.length > 500
    ) {
      return res.status(400).json({
        message: "One or more delivery address fields are too long."
      });
    }
  }

  const requested = req.body.items;

  if (!Array.isArray(requested) || requested.length < 1 || requested.length > 30) {
    return res.status(400).json({ message: "Your cart is empty or contains too many items." });
  }

  const quantities = new Map();

  for (const item of requested) {
    const id = String(item.productId || "");
    const quantity = Number(item.quantity);

    if (!mongoose.isValidObjectId(id) ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      return res.status(400).json({ message: "Invalid cart item or quantity." });
    }

    quantities.set(id, (quantities.get(id) || 0) + quantity);
  }

  for (const quantity of quantities.values()) {
    if (quantity > 50) {
      return res.status(400).json({ message: "Maximum quantity per product is 50." });
    }
  }

  const reserved = [];
  const orderItems = [];

  try {
    for (const [productId, quantity] of quantities.entries()) {
      const product = await Product.findOneAndUpdate(
        { _id: productId, active: true, stock: { $gte: quantity } },
        { $inc: { stock: -quantity } },
        { new: true }
      );

      if (!product) {
        throw new Error("A product is unavailable or does not have enough stock. Refresh your cart.");
      }

      reserved.push({ productId, quantity });

      orderItems.push({
        product: product._id,
        name: product.name,
        price: product.price,
        quantity,
        lineTotal: product.price * quantity
      });
    }

    const total = orderItems.reduce((sum, item) => sum + item.lineTotal, 0);

    const order = await Order.create({
      customer: req.user._id,
      customerName: req.user.name,
      customerPhone: req.user.phone,
      items: orderItems,
      total,
      currency: "KES",
      fulfillmentMethod,
      deliveryAddress,
      deliveryFee: 0,
      status: "pending",
      paymentStatus: "pending"
    });

    await createCustomerNotification({
      customer: req.user._id,
      order: order._id,
      type: "order_created",
      title: "Order received",
      message: "Your order has been received. Payment is pending."
    });

    return res.status(201).json({
      message: "Order placed. Payment is pending.",
      order
    });
  } catch (error) {
    for (const item of reserved) {
      await Product.updateOne(
        { _id: item.productId },
        { $inc: { stock: item.quantity } }
      ).catch(rollbackError => {
        console.error("Stock rollback failed:", rollbackError.message);
      });
    }

    console.error("Order placement error:", error);
    return res.status(400).json({
      message: error.message || "Could not place your order."
    });
  }
});

app.get("/api/customer/orders", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access required." });
    }

    const orders = await Order.find({ customer: req.user._id })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.json({ orders });
  } catch (error) {
    console.error("Customer order retrieval error:", error);
    res.status(500).json({ message: "Could not load your orders." });
  }
});

// SHOP API: OWNER ORDER MANAGEMENT
app.get("/api/owner/orders", authenticate, ownerOnly, async (req, res) => {
  try {
    const orders = await Order.find()
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    res.json({ orders });
  } catch (error) {
    console.error("Owner order retrieval error:", error);
    res.status(500).json({ message: "Could not load orders." });
  }
});

app.patch("/api/owner/orders/:id/status", authenticate, ownerOnly, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid order ID." });
    }

    const allowed = ["processing", "ready", "completed", "cancelled"];
    const status = String(req.body.status || "");

    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Invalid order status." });
    }

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found." });

    if (order.status === "completed" || order.status === "cancelled") {
      return res.status(409).json({ message: "This order is already closed." });
    }

    const previousStatus = order.status;
    order.status = status;
    await order.save();

    if (status === "cancelled" && previousStatus !== "cancelled") {
      for (const item of order.items) {
        await Product.updateOne(
          { _id: item.product },
          { $inc: { stock: item.quantity } }
        );
      }
    }

    const orderNotification = {
      processing: {
        type: "order_processing",
        title: "Order processing",
        message: "The spa has started preparing your order."
      },
      ready: {
        type: "order_ready",
        title: "Order ready",
        message: "Your order is ready for collection."
      },
      completed: {
        type: "order_completed",
        title: "Order completed",
        message: "Your order has been marked as completed."
      },
      cancelled: {
        type: "order_cancelled",
        title: "Order cancelled",
        message: "Your order was cancelled. Any reserved stock has been restored."
      }
    }[status];

    if (orderNotification) {
      await createCustomerNotification({
        customer: order.customer,
        order: order._id,
        ...orderNotification
      });
    }

    res.json({ message: "Order status updated.", order });
  } catch (error) {
    console.error("Order status update error:", error);
    res.status(500).json({ message: "Could not update order status." });
  }
});

// Customer registration. Public registration can never create an owner.
app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !phone || !password) {
      return res.status(400).json({ message: "All fields are required." });
    }

    if (String(password).length < 8) {
      return res.status(400).json({ message: "Password must have at least 8 characters." });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }

    const existing = await User.findOne({ email: normalizedEmail });

    if (existing) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      phone: String(phone).trim(),
      password: hashedPassword,
      role: "customer"
    });

    res.status(201).json({
      message: "Your account has been created.",
      token: createToken(user),
      user: publicUser(user)
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "This email is already registered." });
    }
    console.error(error);
    res.status(500).json({ message: "Registration failed." });
  }
});

// Login for both owners and customers.
app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required." });
    }

    const user = await User.findOne({ email }).select("+password");

    if (!user || !user.active || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Incorrect email or password." });
    }

    res.json({
      message: "Login successful.",
      token: createToken(user),
      user: publicUser(user)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Login failed." });
  }
});

// Create the first owner account. Requires the private setup key.
app.post("/api/setup/owner", async (req, res) => {
  try {
    const setupKey = req.headers["x-setup-key"];

    if (!process.env.OWNER_SETUP_KEY ||
        setupKey !== process.env.OWNER_SETUP_KEY) {
      return res.status(403).json({ message: "Invalid setup authorization." });
    }

    if (await User.exists({ role: "owner" })) {
      return res.status(409).json({ message: "An owner account already exists." });
    }

    const { name, email, phone, password } = req.body;

    if (!name || !email || !phone || !password || String(password).length < 8) {
      return res.status(400).json({
        message: "Provide name, email, phone and a password of at least 8 characters."
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    if (await User.exists({ email: normalizedEmail })) {
      return res.status(409).json({ message: "This email is already registered." });
    }

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      phone: String(phone).trim(),
      password: await bcrypt.hash(password, 12),
      role: "owner"
    });

    res.status(201).json({
      message: "Owner account created successfully.",
      user: publicUser(user)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Owner setup failed." });
  }
});


// Submit an appointment request.
app.post("/api/bookings", async (req, res) => {
  try {
    const { name, phone, service, date, message } = req.body;

    const cleanName = String(name || "").trim();
    const cleanPhone = String(phone || "").trim();
    const cleanService = String(service || "").trim();
    const cleanMessage = String(message || "").trim();

    if (!cleanName || !cleanPhone || !cleanService || !date) {
      return res.status(400).json({
        message: "Name, phone, service and preferred date are required."
      });
    }

    if (
      cleanName.length > 100 ||
      cleanPhone.length > 25 ||
      cleanService.length > 100 ||
      cleanMessage.length > 1000
    ) {
      return res.status(400).json({
        message: "One or more fields exceed the allowed length."
      });
    }

    const preferredDate = new Date(date);

    if (Number.isNaN(preferredDate.getTime())) {
      return res.status(400).json({
        message: "Invalid appointment date."
      });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const requestedDay = new Date(preferredDate);
    requestedDay.setHours(0, 0, 0, 0);

    if (requestedDay < today) {
      return res.status(400).json({
        message: "Please select today or a future date."
      });
    }

    let customer = null;
    const header = req.headers.authorization || "";

    if (header.startsWith("Bearer ")) {
      try {
        const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
        const account = await User.findById(decoded.id);
        if (account && account.active && account.role === "customer") {
          customer = account._id;
        }
      } catch {
        // A public booking does not require an account.
      }
    }

    const booking = await Booking.create({
      customerName: cleanName,
      customerPhone: cleanPhone,
      service: cleanService,
      preferredDate,
      message: cleanMessage,
      customer
    });

    await createCustomerNotification({
      customer: booking.customer,
      booking: booking._id,
      type: "booking_created",
      title: "Appointment request received",
      message: `Your request for ${booking.service} has been received and is pending confirmation.`
    });

    res.status(201).json({
      message: "Appointment request received.",
      booking: {
        id: booking._id,
        status: booking.status,
        customerName: booking.customerName,
        service: booking.service,
        preferredDate: booking.preferredDate
      }
    });
  } catch (error) {
    console.error("Booking creation failed:", error);
    res.status(500).json({ message: "Could not submit your booking." });
  }
});


// Customer notification centre.
app.get("/api/customer/notifications", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access required." });
    }

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ customer: req.user._id })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Notification.countDocuments({
        customer: req.user._id,
        readAt: null
      })
    ]);

    res.json({ notifications, unreadCount });
  } catch (error) {
    console.error("Customer notifications error:", error);
    res.status(500).json({ message: "Could not load notifications." });
  }
});

app.patch("/api/customer/notifications/:id/read", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access required." });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid notification ID." });
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, customer: req.user._id, readAt: null },
      { $set: { readAt: new Date() } },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({ message: "Notification not found or already read." });
    }

    res.json({ message: "Notification marked as read.", notification });
  } catch (error) {
    console.error("Mark notification read error:", error);
    res.status(500).json({ message: "Could not update notification." });
  }
});

app.patch("/api/customer/notifications/read-all", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access required." });
    }

    const result = await Notification.updateMany(
      { customer: req.user._id, readAt: null },
      { $set: { readAt: new Date() } }
    );

    res.json({
      message: "All notifications marked as read.",
      modifiedCount: result.modifiedCount
    });
  } catch (error) {
    console.error("Mark all notifications read error:", error);
    res.status(500).json({ message: "Could not update notifications." });
  }
});

// Owner-only booking list.
app.get("/api/customer/bookings", authenticate, async (req, res) => {
  try {
    const bookings = await Booking.find({ customer: req.user._id })
      .sort({ createdAt: -1 })
      .limit(200)
      .select("customerName customerPhone service preferredDate message status createdAt");

    res.json({ bookings });
  } catch (error) {
    console.error("Customer bookings error:", error);
    res.status(500).json({ message: "Could not load your appointments." });
  }
});

app.get("/api/owner/bookings", authenticate, ownerOnly, async (req, res) => {
  try {
    const bookings = await Booking.find()
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    res.json({ bookings });
  } catch (error) {
    console.error("Booking retrieval failed:", error);
    res.status(500).json({ message: "Could not load bookings." });
  }
});

// Owner-only booking status updates.
app.patch("/api/owner/bookings/:id/status", authenticate, ownerOnly, async (req, res) => {
  try {
    const allowed = ["confirmed", "rejected", "completed", "cancelled"];
    const status = String(req.body.status || "").toLowerCase();

    if (!allowed.includes(status)) {
      return res.status(400).json({ message: "Invalid booking status." });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid booking ID." });
    }

    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      return res.status(404).json({ message: "Booking not found." });
    }

    const previousStatus = booking.status;
    booking.status = status;
    await booking.save();

    if (previousStatus !== status && booking.customer) {
      const statusMessages = {
        confirmed: {
          type: "booking_confirmed",
          title: "Appointment confirmed",
          message: `Your ${booking.service} appointment has been confirmed.`
        },
        rejected: {
          type: "booking_rejected",
          title: "Appointment update",
          message: `Your ${booking.service} appointment request was declined. Please contact us if you need assistance.`
        },
        completed: {
          type: "booking_completed",
          title: "Appointment completed",
          message: `Your ${booking.service} appointment has been marked as completed. Thank you for choosing Cassie's Spa.`
        },
        cancelled: {
          type: "booking_cancelled",
          title: "Appointment cancelled",
          message: `Your ${booking.service} appointment has been cancelled.`
        }
      };

      const notification = statusMessages[status];

      await createCustomerNotification({
        customer: booking.customer,
        booking: booking._id,
        ...notification
      });
    }

    res.json({ message: "Booking status updated.", booking });
  } catch (error) {
    console.error("Booking update failed:", error);
    res.status(500).json({ message: "Could not update booking." });
  }
});

// Customer can update only their own basic profile.
app.patch("/api/customer/profile", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access required." });
    }

    const name = String(req.body.name || "").trim();
    const phone = String(req.body.phone || "").trim();

    if (!name || !phone) {
      return res.status(400).json({ message: "Name and phone number are required." });
    }

    if (name.length > 100 || phone.length > 25) {
      return res.status(400).json({ message: "Profile details exceed the allowed length." });
    }

    req.user.name = name;
    req.user.phone = phone;
    await req.user.save();

    res.json({
      message: "Profile updated successfully.",
      user: publicUser(req.user)
    });
  } catch (error) {
    console.error("Customer profile update failed:", error);
    res.status(500).json({ message: "Could not update your profile." });
  }
});

// Customers may cancel only their own pending appointments.
app.patch("/api/customer/bookings/:id/cancel", authenticate, async (req, res) => {
  try {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access required." });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid booking ID." });
    }

    const booking = await Booking.findOneAndUpdate(
      {
        _id: req.params.id,
        customer: req.user._id,
        status: "pending"
      },
      { $set: { status: "cancelled" } },
      { new: true, runValidators: true }
    );

    if (!booking) {
      return res.status(404).json({
        message: "Appointment not found or it is no longer eligible for cancellation."
      });
    }

    await createCustomerNotification({
      customer: booking.customer,
      booking: booking._id,
      type: "booking_cancelled",
      title: "Appointment cancelled",
      message: `Your ${booking.service} appointment request has been cancelled.`
    });

    res.json({ message: "Appointment cancelled.", booking });
  } catch (error) {
    console.error("Customer cancellation failed:", error);
    res.status(500).json({ message: "Could not cancel this appointment." });
  }
});

// Current logged-in account.
app.get("/api/auth/me", authenticate, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// Example protected owner endpoint.
app.get("/api/owner", authenticate, ownerOnly, (req, res) => {
  res.json({ message: "Owner access verified." });
});

async function start() {
  if (!process.env.MONGODB_URI ||
      !process.env.JWT_SECRET ||
      !process.env.OWNER_SETUP_KEY ||
      process.env.JWT_SECRET.startsWith("REPLACE_") ||
      process.env.OWNER_SETUP_KEY.startsWith("REPLACE_")) {
    console.error("Configure MONGODB_URI, JWT_SECRET and OWNER_SETUP_KEY in .env");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);

  const port = process.env.PORT || 5000;

  app.listen(port, "0.0.0.0", () => {
    console.log(`Cassie's Spa API running on port ${port}`);
    console.log("MongoDB connected.");
  });
}

start().catch(error => {
  console.error("Server startup failed:", error.message);
  process.exit(1);
});
