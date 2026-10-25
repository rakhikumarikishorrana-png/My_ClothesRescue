
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254
    },
    phone: {
      type: String,
      required: true,
      match: /^[6-9][0-9]{9}$/
    },
    location: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },
    role: {
  type: String,
  required: true,
  enum: ["Donor", "Receiver", "Volunteer", "Member"],
  default: "Member"
},
    password: {
      type: String,
      required: true,
      select: false
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
