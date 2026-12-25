const { create } = require("express-handlebars")

module.exports = create({
  extname: ".hbs",
  defaultLayout: "main",
  helpers: {
    money: (value) => Number(value || 0).toFixed(2),
    date: (value) => new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC",
    eq: (a, b) => a === b,
    string: (value) => String(value ?? ""),
  },
})
