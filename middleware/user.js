const isLoggedIn = (req, res, next) => {
  if (req.session.user) return next()
  res.redirect("/user/login")
}

const isLoggedOut = (req, res, next) => {
  if (!req.session.user) return next()
  res.redirect("/")
}

const isAdmin = (req, res, next) => {
  if (!req.session.user) return res.redirect("/user/login")
  if (req.session.user.isClerk) return next()
  res.status(403).render("general/error", {
    title: "Access denied",
    message: "Only administrators can open this page.",
  })
}

module.exports = { isLoggedIn, isLoggedOut, isAdmin }
