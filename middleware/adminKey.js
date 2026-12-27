// Demo protection only. In the complete platform, replace this with
// middleware that checks the logged-in user's Admin role.
function requireAdminKey(req, res, next) {
  const expectedKey = process.env.ADMIN_API_KEY;
  const providedKey = req.get("x-admin-key");

  if (!expectedKey || !providedKey || providedKey !== expectedKey) {
    return res.status(401).json({
      success: false,
      message: "Admin access required. Check your demo Admin key."
    });
  }

  next();
}

module.exports = requireAdminKey;
