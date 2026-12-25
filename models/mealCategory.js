const mongoose = require("mongoose")

const schema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  displayName: { type: String, trim: true },
})

module.exports = mongoose.model("mealCategory", schema)
