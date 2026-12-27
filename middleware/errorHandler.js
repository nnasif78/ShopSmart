function notFound(req, res) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`
  });
}

function errorHandler(err, req, res, next) {
  console.error(err);

  if (err.code === "ER_NO_REFERENCED_ROW_2") {
    return res.status(400).json({
      success: false,
      message: "The selected category does not exist."
    });
  }

  res.status(500).json({
    success: false,
    message: "Something went wrong on the server. Please try again."
  });
}

module.exports = { notFound, errorHandler };
