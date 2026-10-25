
const multer = require("multer");
const { cloudinary, storage } = require("../cloudinary");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Donation = require("../models/Donation");

const router = express.Router();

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
      return cb(
        new Error("Only JPG, PNG, and WebP images are allowed.")
      );
    }

    cb(null, true);
  }
});

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      message: "Please log in to continue."
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId =
      decoded.id || decoded.userId || decoded._id || decoded.sub;

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(401).json({
        message: "Invalid login session. Please log in again."
      });
    }

    req.userId = userId;
    req.tokenUser = decoded;
    next();
  } catch (error) {
    return res.status(401).json({
      message: "Your login session has expired. Please log in again."
    });
  }
}

// Save a donation for the authenticated user.
router.post(
  "/",
  authenticateToken,
  imageUpload.single("photo"),
  async (req, res) => {
    try {
      const {
        title,
        category,
        size,
        condition,
        quantity,
        description,
        location
      } = req.body;

      if (
        !title ||
        !category ||
        !size ||
        !condition ||
        quantity === undefined ||
        !description ||
        !location
      ) {
        return res.status(400).json({
          message: "Please complete all required donation fields."
        });
      }

      const donation = await Donation.create({
        title: String(title).trim(),
        category,
        size,
        condition,
        quantity: Number(quantity),
        description: String(description).trim(),
        location: String(location).trim(),
        imageUrl: req.file ? req.file.path : "",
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
        return res.status(400).json({
          message: "Invalid donation details. Please check the form."
        });
      }

      console.error("Create donation error:", error.message);

      return res.status(500).json({
        message: "Server error while saving the donation."
      });
    }
  }
);

// List available donations.
router.get("/", async (req, res) => {
  try {
    const donations = await Donation.find({ status: "Available" })
      .populate("donor", "fullName location")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ donations });
  } catch (error) {
    console.error("List donations error:", error.message);

    return res.status(500).json({
      message: "Server error while loading donations."
    });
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

    return res.status(500).json({
      message: "Server error while loading your donations."
    });
  }
});

// Handle image-upload errors.
router.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({
      message:
        err.code === "LIMIT_FILE_SIZE"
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

    const donation = await Donation.findOne({
      _id: req.params.id,
      donor: req.userId
    });

    if (!donation) {
      return res.status(404).json({
        message:
          "Donation not found or you do not have permission to delete it."
      });
    }

    // Delete the database record.
    await Donation.deleteOne({ _id: donation._id });

    // Delete the associated image from our Cloudinary folder.
    if (donation.imageUrl) {
      try {
        const imageUrl = new URL(donation.imageUrl);
        const parts = imageUrl.pathname.split("/");
        const uploadIndex = parts.indexOf("upload");

        // Only process URLs from Cloudinary in our designated folder.
        if (
          imageUrl.hostname === "res.cloudinary.com" &&
          uploadIndex !== -1
        ) {
          // Skip the version segment (e.g. v1234567890), if present.
          let imageParts = parts.slice(uploadIndex + 1);

          if (
            imageParts.length > 0 &&
            /^v\d+$/.test(imageParts[0])
          ) {
            imageParts = imageParts.slice(1);
          }

          // Cloudinary public ID excludes the file extension.
          const publicId = imageParts
            .join("/")
            .replace(/\.[^/.]+$/, "");

          if (publicId.startsWith("my-clothesrescue/")) {
            const result = await cloudinary.uploader.destroy(publicId, {
              resource_type: "image"
            });

            if (result.result !== "ok" && result.result !== "not found") {
              console.error("Cloudinary image deletion result:", result.result);
            }
          }
        }
      } catch (imageError) {
        console.error(
          "Could not delete Cloudinary photo:",
          imageError.message
        );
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
