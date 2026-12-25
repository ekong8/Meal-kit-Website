const { create } = require("express-handlebars")

// Unsplash 사진은 화면에 필요한 크기로 요청하고, 직접 올린 사진은 주소를 그대로 씁니다.
const isRemote = (pic) => String(pic).startsWith("https://images.unsplash.com/")
const resize = (pic, width) => (isRemote(pic) ? `${pic}&w=${width}&h=${Math.round(width * 0.75)}` : pic)

module.exports = create({
  extname: ".hbs",
  defaultLayout: "main",
  helpers: {
    money: (value) => Number(value || 0).toFixed(2),
    photo: resize,
    photoSet: (pic) => (isRemote(pic) ? [400, 700, 1100].map((width) => `${resize(pic, width)} ${width}w`).join(", ") : ""),
    date: (value) => new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC",
    eq: (a, b) => a === b,
    string: (value) => String(value ?? ""),
  },
})
