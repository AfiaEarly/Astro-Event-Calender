const section = document.querySelector("#events");
const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()); // midnight today

// Places to choose from. Add your own: name, latitude, longitude, time zone
const places = [
  { name: "Bogura", lat: 24.85, lon: 89.37, zone: "Asia/Dhaka" },
  { name: "Dhaka", lat: 23.81, lon: 90.41, zone: "Asia/Dhaka" },
  { name: "Chattogram", lat: 22.36, lon: 91.78, zone: "Asia/Dhaka" },
  { name: "Kolkata", lat: 22.57, lon: 88.36, zone: "Asia/Kolkata" },
  { name: "Dubai", lat: 25.20, lon: 55.27, zone: "Asia/Dubai" },
  { name: "London", lat: 51.51, lon: -0.13, zone: "Europe/London" },
  { name: "New York", lat: 40.71, lon: -74.01, zone: "America/New_York" },
  { name: "Tokyo", lat: 35.68, lon: 139.69, zone: "Asia/Tokyo" },
  { name: "Sydney", lat: -33.87, lon: 151.21, zone: "Australia/Sydney" }
];
let place = places[0];
try { place = JSON.parse(localStorage.getItem("place")) || place; } catch {}

// "YYYY-MM-DD" of a moment, in the chosen place's time zone
const dayKey = date => date.toLocaleDateString("en-CA", { timeZone: place.zone });
const pad = n => String(n).padStart(2, "0");

// 1. Meteor showers: usual date, "dec" = height of the radiant in the sky,
const showers = [
  ["Quadrantids", 1, 3, 49], ["Lyrids", 4, 22, 34], ["Eta Aquariids", 5, 6, -1],
  ["Perseids", 8, 12, 58], ["Orionids", 10, 21, 16], ["Leonids", 11, 17, 22],
  ["Geminids", 12, 14, 33], ["Ursids", 12, 22, 76]
];

// 2. All events between two dates (works for any month or year)
function getEvents(start, end) {
  const list = [];
  const add = (name, type, date, extra) =>
    list.push({ id: `${name}|${date.getTime()}`, name, type, date, key: dayKey(date), ...extra });
  const names = ["New Moon", "First Quarter", "Full Moon", "Last Quarter"];

  for (let p = Astronomy.SearchMoonQuarter(start); p.time.date < end; p = Astronomy.NextMoonQuarter(p)) {
    add(names[p.quarter], "moon", p.time.date);
  }
  for (let e = Astronomy.SearchGlobalSolarEclipse(start); e.peak.date < end; e = Astronomy.NextGlobalSolarEclipse(e.peak)) {
    add(`Solar Eclipse (${e.kind})`, "eclipse", e.peak.date, { solar: true });
  }
  for (let e = Astronomy.SearchLunarEclipse(start); e.peak.date < end; e = Astronomy.NextLunarEclipse(e.peak)) {
    add(`Lunar Eclipse (${e.kind})`, "eclipse", e.peak.date, { half: e.sd_partial || e.sd_penum });
  }
  for (let year = start.getFullYear(); year <= end.getFullYear(); year++) {
    for (const [name, month, day, dec] of showers) {
      const date = new Date(year, month - 1, day);
      if (date >= start && date < end) {
        add(`${name} Meteor Shower`, "meteor", date, { dec, key: `${year}-${pad(month)}-${pad(day)}` });
      }
    }
  }
  return list.sort((a, b) => a.date - b.date);
}

// 3. Can it be seen from the chosen place?
function visibility(event) {
  if (event.type === "moon") return "";
  const observer = new Astronomy.Observer(place.lat, place.lon, 0);

  if (event.type === "meteor") {
    const height = 90 - Math.abs(place.lat - event.dec);
    if (height <= 0) return `Not visible from ${place.name}.`;
    return height < 25 ? `Weak from ${place.name}: it stays low in the sky.` : `Can be seen from ${place.name}.`;
  }

  if (event.solar) {
    const local = Astronomy.SearchLocalSolarEclipse(new Date(event.date - 2 * 86400000), observer);
    const sameEclipse = Math.abs(local.peak.time.date - event.date) < 86400000;
    const sunUp = [local.partial_begin, local.peak, local.partial_end].some(x => x.altitude > 0);
    if (!sameEclipse || !sunUp) return `Not visible from ${place.name}.`;
    return `Visible from ${place.name} (${local.kind}). Local peak: ${formatTime(local.peak.time.date)}` +
      (local.peak.altitude > 0 ? "." : ", with the Sun below the horizon.");
  }

  // lunar: is the Moon above the horizon at the start, peak or end?
  const moonUp = [-event.half, 0, event.half].some(minutes => {
    const time = new Date(event.date.getTime() + minutes * 60000);
    const eq = Astronomy.Equator(Astronomy.Body.Moon, time, observer, true, true);
    return Astronomy.Horizon(time, observer, eq.ra, eq.dec, "normal").altitude > 0;
  });
  return moonUp ? `Visible from ${place.name}.` : `Not visible from ${place.name}.`;
}

const formatDay = e => new Date(e.key + "T12:00:00Z").toDateString();
const formatTime = date => date.toLocaleString("en", { timeZone: place.zone, dateStyle: "medium", timeStyle: "short" });

// text for the peak time of an eclipse
const peakText = e => `Peak: ${formatTime(e.date)}`;

// moonrise (direction 1) or moonset (direction -1) on a date at the chosen place
function moonTime(key, direction) {
  const utc = Date.parse(key + "T00:00:00Z");
  const local = new Date(utc).toLocaleString("sv", { timeZone: place.zone }).replace(" ", "T");
  const start = new Date(utc - (Date.parse(local + "Z") - utc)); // midnight at that place
  const observer = new Astronomy.Observer(place.lat, place.lon, 0);
  const found = Astronomy.SearchRiseSet(Astronomy.Body.Moon, observer, direction, start, 1);
  return found
    ? found.date.toLocaleTimeString("en", { timeZone: place.zone, hour: "numeric", minute: "2-digit" })
    : "None on this day";
}

// upcoming events (next 3 years) for the list and countdown
let events = [];
function loadUpcoming() {
  const todayKey = dayKey(now);
  const end = new Date(now.getFullYear() + 3, now.getMonth(), now.getDate());
  events = getEvents(new Date(today - 2 * 86400000), end).filter(e => e.key >= todayKey);
}
loadUpcoming();

// 6. Show the events that match the filter and search
const search = document.querySelector("#search");
const buttons = document.querySelectorAll(".controls button");
let currentType = "all";

function showEvents() {
  // remove the old cards first
  section.querySelectorAll(".event-card").forEach(card => card.remove());

  const text = search.value.toLowerCase();

  const matches = events.filter(event =>
    (currentType === "all" || event.type === currentType) &&
    event.name.toLowerCase().includes(text)
  );

  for (const event of matches.slice(0, 12)) {
    section.insertAdjacentHTML("beforeend", `
      <article class="event-card ${event.type}" data-id="${event.id}">
        <h3>${event.name}</h3>
        <p>${event.type === "eclipse" ? peakText(event) : formatDay(event)}</p>
      </article>
    `);
  }
}

// 7. React to typing and clicking
search.addEventListener("input", showEvents);

buttons.forEach(button => {
  button.addEventListener("click", () => {
    currentType = button.dataset.type;
    buttons.forEach(b => b.classList.remove("active"));
    button.classList.add("active");
    showEvents();
  });
});

showEvents();

// 8. Monthly calendar
const grid = document.querySelector("#grid");
const title = document.querySelector("#month-title");
const shown = new Date(now.getFullYear(), now.getMonth(), 1);
const icons = { moon: "🌙", eclipse: "🌘", meteor: "☄️" };

let monthEvents = [];

function showCalendar() {
  const year = shown.getFullYear();
  const month = shown.getMonth();
  title.textContent = shown.toLocaleString("en", { month: "long", year: "numeric" });

  grid.innerHTML = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    .map(d => `<div class="day-name">${d}</div>`).join("");

  // empty boxes before the 1st
  grid.innerHTML += "<div></div>".repeat(new Date(year, month, 1).getDay());

  // day 0 of next month = last day of this month
  const totalDays = new Date(year, month + 1, 0).getDate();

  // calculate this month's events, past or future
  monthEvents = getEvents(new Date(year, month, -2), new Date(year, month + 1, 3));

  for (let day = 1; day <= totalDays; day++) {
    const key = `${year}-${pad(month + 1)}-${pad(day)}`;
    const todays = monthEvents.filter(e => e.key === key);
    const marks = todays.map(e => `<span title="${e.name}" data-id="${e.id}">${icons[e.type]}</span>`).join("");
    const todayClass = key === dayKey(now) ? "today" : "";

    grid.innerHTML += `<div class="day ${todayClass}">${day}${marks}</div>`;
  }
}

document.querySelector("#prev").addEventListener("click", () => {
  shown.setMonth(shown.getMonth() - 1);
  showCalendar();
});

document.querySelector("#next").addEventListener("click", () => {
  shown.setMonth(shown.getMonth() + 1);
  showCalendar();
});

showCalendar();

// 9. Details popup
const dialog = document.querySelector("#details");
const info = {
  moon: "A main phase of the Moon.",
  eclipse: "An eclipse is only visible from some parts of Earth. Never look at the Sun without proper eclipse glasses.",
  meteor: "Best seen from a dark place, away from city lights. The peak date can shift by about a day."
};

function openDetails(event) {
  document.querySelector("#d-name").textContent = event.name;
  const dateLine = document.querySelector("#d-date");
  if (event.type === "meteor") {
    dateLine.innerHTML = `${formatDay(event)}<br>
      <strong>Peak:</strong> Around this date (exact hour changes yearly)<br>
      <strong>Best time:</strong> Midnight until dawn`;
  } else if (event.type === "moon") {
    dateLine.innerHTML = `${formatTime(event.date)}<br>
      <strong>Moonrise:</strong> ${moonTime(event.key, 1)}<br>
      <strong>Moonset:</strong> ${moonTime(event.key, -1)}`;
  } else {
    dateLine.textContent = peakText(event);
  }
  document.querySelector("#d-visible").textContent = event.type === "meteor" ? "" : visibility(event);
  document.querySelector("#d-info").textContent = info[event.type];
  dialog.showModal();
}

// click on a card
section.addEventListener("click", e => {
  const card = e.target.closest(".event-card");
  if (card) openDetails(events.find(ev => ev.id === card.dataset.id));
});

// click on a calendar icon
grid.addEventListener("click", e => {
  if (e.target.dataset.id) openDetails(monthEvents.find(ev => ev.id === e.target.dataset.id));
});

// 10. Countdown to the next event
function updateCountdown() {
  const next = events.find(e => e.date > new Date());
  const seconds = Math.floor((next.date - new Date()) / 1000);

  const d = Math.floor(seconds / 86400);
  const h = Math.floor(seconds / 3600) % 24;
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;

  document.querySelector("#countdown").textContent =
    `Next: ${next.name} in ${d}d ${h}h ${m}m ${s}s`;
}

updateCountdown();
setInterval(updateCountdown, 1000);

// 11. Choose a location
const select = document.querySelector("#location");
const status = document.querySelector("#loc-status");

function fillSelect() {
  const options = places.some(p => p.name === place.name) ? places : [place, ...places];
  select.innerHTML = options.map(p => `<option>${p.name}</option>`).join("");
  select.value = place.name;
  status.textContent = `Times and visibility are for ${place.name} (${place.zone}).`;
}

function setPlace(newPlace) {
  place = newPlace;
  try { localStorage.setItem("place", JSON.stringify(place)); } catch {}
  fillSelect();
  loadUpcoming();
  showEvents();
  showCalendar();
  updateCountdown();
}

select.addEventListener("change", () => setPlace(places.find(p => p.name === select.value) || place));

document.querySelector("#locate").addEventListener("click", () => {
  if (!navigator.geolocation) {
    status.textContent = "This browser cannot find your location. Pick a city from the list.";
    return;
  }
  status.textContent = "Finding your location...";
  navigator.geolocation.getCurrentPosition(
    position => setPlace({
      name: "My location",
      lat: position.coords.latitude,
      lon: position.coords.longitude,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone
    }),
    () => status.textContent = "Could not get your location. Allow access, or pick a city from the list."
  );
});

fillSelect();