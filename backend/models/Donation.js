const mongoose = require("mongoose");

const donationSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 80 },
    category: {
      type: String,
      required: true,
      enum: ["Men", "Women", "Kids", "Winter", "Traditional", "Other"]
    },
    size: {
      type: String,
      required: true,
      enum: ["XS", "S", "M", "L", "XL", "XXL", "Free Size", "Various Sizes", "Not Applicable"]
    },
    condition: {
      type: String,
      required: true,
      enum: ["New", "Like New", "Gently Used"]
    },
    quantity: { type: Number, required: true, min: 1, max: 100 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 500 },
    location: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    imageUrl: { type: String, default: "" },
    donor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["Available", "Reserved", "Completed"], default: "Available" }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Donation", donationSchema);
