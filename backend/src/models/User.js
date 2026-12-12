import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    username: {
      type: String, required: true, unique: true, lowercase: true, trim: true,
      minlength: 3, maxlength: 30, match: /^[a-z0-9_]+$/,
    },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, default: undefined },
    emailVerified: { type: Boolean, default: true },
    emailVerificationCodeHash: { type: String, select: false },
    emailVerificationExpiresAt: { type: Date, select: false },
    verificationAttempts: { type: Number, default: 0, select: false },
    password: { type: String, required: true, minlength: 8, select: false },
    role: { type: String, enum: ["client", "freelancer", "admin"], required: true },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    suspendedReason: { type: String, default: "" },
    avatar: { type: String, default: "" },
    lastLoginAt: Date,
  },
  { timestamps: true }
);

userSchema.index({ role: 1, status: 1 });
userSchema.index({ phone: 1 }, { unique: true, sparse: true });

// Hash the password only when it was set or changed.
userSchema.pre("save", async function () {
  if (this.isModified("password")) this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.emailVerificationCodeHash;
    delete ret.emailVerificationExpiresAt;
    delete ret.verificationAttempts;
    delete ret.__v;
    return ret;
  },
});

export default mongoose.model("User", userSchema);
