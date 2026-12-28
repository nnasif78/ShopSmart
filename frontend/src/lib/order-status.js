const statusPresentations = {
  pending: {
    label: "Pending",
    className: "bg-amber-50 text-amber-700"
  }
};

const unavailablePresentation = {
  label: "Status unavailable",
  className: "bg-slate-100 text-slate-600"
};

export function getOrderStatusPresentation(status) {
  if (typeof status !== "string") return unavailablePresentation;
  const normalizedStatus = status.trim().toLowerCase();
  return statusPresentations[normalizedStatus] || unavailablePresentation;
}
