import express from "express";
import {
  getEnrollmentStatus,
  enrollInHub,
  getProfile,
  updateProfile,
  getMerchantListings,
  submitListing,
  updateListing,
  deleteListing,
  toggleVisibility,
  toggleOccupancy,
  getMerchantOrders,
  updateFulfillment,
  getSettlements,
} from "./marketplaceMerchant.controller.js";
import { protect } from "../../middleware/auth.middleware.js";
import { requireModuleForBusiness } from "../../middleware/module.middleware.js";

const router = express.Router({ mergeParams: true });

// All merchant portal routes require authentication
router.use(protect);

// Chama-owned storefronts follow the owning chama's module switches.
router.use(requireModuleForBusiness("marketplace"));

// Category Enrollments
router.get("/status", getEnrollmentStatus);
router.post("/enroll", enrollInHub);

// Seller-controlled store name, look & feel, and pause switch
router.get("/profile", getProfile);
router.put("/profile", updateProfile);

// Listings Management & Submission
router.get("/listings", getMerchantListings);
router.post("/listings", submitListing);
router.put("/listings/:listingId", updateListing);
router.delete("/listings/:listingId", deleteListing);
router.patch("/listings/:listingId/visibility", toggleVisibility);
router.patch("/listings/:listingId/occupancy", toggleOccupancy);

// Marketplace Orders & Fulfillment
router.get("/orders", getMerchantOrders);
router.patch("/orders/:orderId/fulfillment", updateFulfillment);

// Net Settlements & Balances
router.get("/settlements", getSettlements);

export default router;
