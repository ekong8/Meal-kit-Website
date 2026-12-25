const mongoose = require("mongoose")
const bcrypt = require("bcryptjs")

const userSchema = new mongoose.Schema({
  firstName: { type: String, required: true, trim: true, maxlength: 50 },
  lastName: { type: String, required: true, trim: true, maxlength: 50 },
  username: { type: String, required: true, unique: true, trim: true, lowercase: true },
  password: { type: String, required: true },
  isClerk: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
})

// 비밀번호가 바뀐 경우에만 해시합니다. 확인하지 않으면 다른 정보를 저장할 때 해시가 두 번 됩니다.
userSchema.pre("save", async function () {
  if (this.isModified("password")) {
    this.password = await bcrypt.hash(this.password, 10)
  }
})

module.exports = mongoose.model("Users", userSchema)
