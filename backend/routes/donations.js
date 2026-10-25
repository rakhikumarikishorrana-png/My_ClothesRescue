const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Donation = require("../models/Donation");

const router = express.Router();
const uploadsDir = path.join(__dirname, "..", "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
  },

  filename: function (req, file, cb) {
    const extension = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/webp": ".webp"
    }[file.mimetype];

    cb(null, crypto.randomUUID() + extension);
  }
});

const imageUpload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  },
  fileFilter: function (req, file, cb) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return cb(new Error("Only JPG, PNG, and WebP images are allowed."));
    }

    cb(null, true);
  }
});
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.id || decoded.userId || decoded._id || decoded.sub;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(401).json({ message: "Invalid login session. Please log in again." });
    }
    req.userId = userId;
    req.tokenUser = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: "Your login session has expired. Please log in again." });
  }
}

// Save a donation for the authenticated user.
router.post("/", authenticateToken, imageUpload.single("photo"), async (req, res) => {
  try {
    
    const { title, category, size, condition, quantity, description, location } = req.body;

    if (!title || !category || !size || !condition || quantity === undefined || !description || !location) {
      return res.status(400).json({ message: "Please complete all required donation fields." });
    }

    const donation = await Donation.create({
      title: String(title).trim(),
      category,
      size,
      condition,
      quantity: Number(quantity),
      description: String(description).trim(),
      location: String(location).trim(),
      imageUrl: req.file ? "/uploads/" + req.file.filename : "",
      donor: req.userId
    });

    return res.status(201).json({
      message: "Donation saved successfully!",
      donation: {
        id: donation._id,
        title: donation.title,
        category: donation.category,
        size: donation.size,
        condition: donation.condition,
        quantity: donation.quantity,
        description: donation.description,
        location: donation.location,
        status: donation.status,
        imageUrl: donation.imageUrl,
        createdAt: donation.createdAt
      }
    });
  } catch (error) {
    if (error.name === "ValidationError" || error.name === "CastError") {
      return res.status(400).json({ message: "Invalid donation details. Please check the form." });
    }
    console.error("Create donation error:", error.message);
    return res.status(500).json({ message: "Server error while saving the donation." });
  }
});

// List available donations (used by the Find Clothes page later).
router.get("/", async (req, res) => {
  try {
    const donations = await Donation.find({ status: "Available" })
      .populate("donor", "fullName location")
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ donations });
  } catch (error) {
    console.error("List donations error:", error.message);
    return res.status(500).json({ message: "Server error while loading donations." });
  }
});

// Return only the authenticated user's donations.
router.get("/mine", authenticateToken, async (req, res) => {
  try {
    const donations = await Donation.find({ donor: req.userId })
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ donations });
  } catch (error) {
    console.error("My donations error:", error.message);
    return res.status(500).json({ message: "Server error while loading your donations." });
  }
});
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      message: err.code === "LIMIT_FILE_SIZE"
        ? "Image must be 5 MB or smaller."
        : "Image upload failed. Please try again."
    });
  }

  if (err) {
    return res.status(400).json({
      message: err.message || "Invalid image upload."
    });
  }

  next();
});
// Delete a donation belonging to the logged-in user.
router.delete("/:id", authenticateToken, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid donation ID."
      });
    }

    // Users can delete only their own donations.
    const donation = await Donation.findOne({
      _id: req.params.id,
      donor: req.userId
    });

    if (!donation) {
      return res.status(404).json({
        message: "Donation not found or you do not have permission to delete it."
      });
    }

    // Delete the database record first.
    await Donation.deleteOne({ _id: donation._id });

    // Delete the uploaded photo, if this donation has one.
    if (donation.imageUrl) {
      const filename = path.basename(donation.imageUrl);
      const imagePath = path.join(
        __dirname,
        "..",
        "uploads",
        filename
      );

      try {
        await fs.promises.unlink(imagePath);
      } catch (fileError) {
        if (fileError.code !== "ENOENT") {
          console.error("Could not delete donation photo:", fileError.message);
        }
      }
    }

    return res.json({
      message: "Donation deleted successfully.",
      deletedId: String(donation._id)
    });
  } catch (error) {
    console.error("Delete donation error:", error.message);

    return res.status(500).json({
      message: "Server error while deleting the donation."
    });
  }
});
module.exports = router;
