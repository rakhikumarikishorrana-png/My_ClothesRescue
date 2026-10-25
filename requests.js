const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Donation = require("../models/Donation");
const ClothingRequest = require("../models/ClothingRequest");

const router = express.Router();

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ message: "Please log in to continue." });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const userId = decoded.id || decoded.userId || decoded._id || decoded.sub;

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

// Submit a request for an available clothing donation.
router.post("/", authenticateToken, async (req, res) => {
  try {
    
    const { donationId, quantity } = req.body;

    if (!donationId || !mongoose.Types.ObjectId.isValid(donationId)) {
      return res.status(400).json({ message: "Please select a valid clothing item." });
    }

    const requestedQuantity = Number(quantity);
    if (!Number.isInteger(requestedQuantity) || requestedQuantity < 1 || requestedQuantity > 100) {
      return res.status(400).json({ message: "Request quantity must be a whole number between 1 and 100." });
    }

    const donation = await Donation.findById(donationId).select(
      "title quantity donor status"
    );

    if (!donation || donation.status !== "Available") {
      return res.status(404).json({ message: "This clothing item is no longer available." });
    }

    if (String(donation.donor) === String(req.userId)) {
      return res.status(400).json({ message: "You cannot request your own donation." });
    }

    if (requestedQuantity > donation.quantity) {
      return res.status(400).json({
        message: "The requested quantity exceeds the available quantity (" + donation.quantity + ")."
      });
    }

    // Prevent duplicate active requests for the same donation by the same user.
    const existingRequest = await ClothingRequest.findOne({
      donation: donation._id,
      requester: req.userId,
      status: { $in: ["Pending", "Approved"] }
    });

    if (existingRequest) {
      return res.status(409).json({
        message: "You already have an active request for this clothing item."
      });
    }

    // Avoid accepting requests that exceed the listed quantity when combined
    // with other pending or approved requests.
    const totals = await ClothingRequest.aggregate([
      {
        $match: {
  donation: donation._id,
  status: { $in: ["Pending", "Approved", "Completed"] }
}
      },
      {
        $group: {
          _id: null,
          requested: { $sum: "$quantity" }
        }
      }
    ]);

    const alreadyRequested = totals.length ? totals[0].requested : 0;
    if (alreadyRequested + requestedQuantity > donation.quantity) {
      return res.status(409).json({
        message: "There is not enough unrequested quantity remaining for this item."
      });
    }

    const request = await ClothingRequest.create({
      donation: donation._id,
      requester: req.userId,
      donor: donation.donor,
      quantity: requestedQuantity
    });

    return res.status(201).json({
      message: "Your clothing request was submitted successfully!",
      request: {
        id: request._id,
        donationId: request.donation,
        title: donation.title,
        quantity: request.quantity,
        status: request.status,
        createdAt: request.createdAt
      }
    });
  } catch (error) {
    console.error("Create clothing request error:", error.message);
    return res.status(500).json({
      message: "Server error while submitting your clothing request."
    });
  }
});


// List requests sent to the logged-in donor.
router.get("/incoming", authenticateToken, async (req, res) => {
  try {
    
    const requests = await ClothingRequest.find({ donor: req.userId })
      .populate("donation", "title category size condition location imageUrl")
      .populate("requester", "fullName location")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ requests });
  } catch (error) {
    console.error("Load incoming requests error:", error.message);
    return res.status(500).json({ message: "Server error while loading incoming requests." });
  }
});

// Donors can approve/reject pending requests, then mark approved handovers completed.
router.patch("/:requestId/status", authenticateToken, async (req, res) => {
  try {

    const { requestId } = req.params;
    const { status } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(requestId)) {
      return res.status(400).json({ message: "Invalid request ID." });
    }
    if (!["Approved", "Rejected", "Completed"].includes(status)) {
      return res.status(400).json({ message: "Status must be Approved, Rejected, or Completed." });
    }

    const request = await ClothingRequest.findOne({ _id: requestId, donor: req.userId });
    if (!request) {
      return res.status(404).json({ message: "Request not found for your account." });
    }

    const allowed =
      (request.status === "Pending" && ["Approved", "Rejected"].includes(status)) ||
      (request.status === "Approved" && status === "Completed");
    if (!allowed) {
      return res.status(409).json({
        message: `Cannot change a ${request.status.toLowerCase()} request to ${status.toLowerCase()}.`
      });
    }

    // Conditional update prevents two concurrent actions from changing the same request.
    const expectedStatus = request.status;
    const updated = await ClothingRequest.findOneAndUpdate(
      { _id: request._id, donor: req.userId, status: expectedStatus },
      { $set: { status } },
      { new: true, runValidators: true }
    );
    if (!updated) {
      return res.status(409).json({ message: "This request was updated by another action. Refresh and try again." });
    }

    return res.json({ message: `Request ${status.toLowerCase()} successfully.`, request: updated });
  } catch (error) {
    console.error("Update request status error:", error.message);
    return res.status(500).json({ message: "Server error while updating the request." });
  }
});

// List the logged-in user's own clothing requests.
router.get("/mine", authenticateToken, async (req, res) => {
  try {
    const requests = await ClothingRequest.find({ requester: req.userId })
      .populate("donation", "title category size condition location imageUrl")
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ requests });
  } catch (error) {
    console.error("Load my clothing requests error:", error.message);
    return res.status(500).json({
      message: "Server error while loading your clothing requests."
    });
  }
});

module.exports = router;
