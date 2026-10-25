const mongoose = require("mongoose");

const clothingRequestSchema = new mongoose.Schema(
  {
    donation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Donation",
      required: true,
      index: true
    },
    requester: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    donor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      max: 100
    },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected", "Completed", "Cancelled"],
      default: "Pending",
      index: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("ClothingRequest", clothingRequestSchema);
