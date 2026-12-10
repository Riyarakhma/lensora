const currentDate = document.getElementById("currentDate");
const now = new Date();
const options = {
  weekday: "long",
  year: "numeric",
  month: "long",
  day: "numeric"
};
currentDate.textContent = now.toLocaleDateString("id-ID", options);