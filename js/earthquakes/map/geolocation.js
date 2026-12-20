/**
 * Geolocation controller (localized in 8 languages):
 * pans on first fix only, shows accuracy circle, safe popup updates, Nominatim reverse geocode.
 */

import { getLang, subscribe, t } from "../i18n/index.js";
import { setUserLocation } from "../state.js";
import { formatCoords } from "../utils/cartography.js";
import { escapeHtml } from "../utils/format.js";
import { showToast } from "../ui/toast.js";

const MOVE_THRESHOLD_DEG = 0.00015; // ~15 m

export function initGeolocation(map, buttonEl) {
  let watchId = null;
  let deviceMarker = null;
  let accuracyCircle = null;
  let hasCenteredOnce = false;
  let lastLookup = { lat: null, lng: null };
  let lastCoords = null;
  let lastAddress = null;

  function buildPopupHtml(lat, lng, heading, accuracy, address) {
    const hdgText =
      heading != null && Number.isFinite(heading)
        ? `${Math.round(heading)}°`
        : "—";
    const accText = Number.isFinite(accuracy)
      ? `±${Math.round(accuracy)} m`
      : "—";
    const addrText = address || t("geo_searching_addr");

    return `
      <div>
        <strong>${escapeHtml(t("geo_your_location"))}</strong><br>
        <span class="mono" style="font-size:11.5px">${escapeHtml(formatCoords(lat, lng))}</span><br>
        <span style="font-size:12px;color:#475569">${escapeHtml(t("geo_heading"))}: ${escapeHtml(
          hdgText
        )} · ${escapeHtml(t("geo_accuracy"))}: ${escapeHtml(accText)}</span><br>
        <em style="font-size:11.5px;color:#64748b">${escapeHtml(addrText)}</em>
      </div>`;
  }

  function movedEnough(lat, lng) {
    return (
      lastLookup.lat === null ||
      Math.abs(lat - lastLookup.lat) > MOVE_THRESHOLD_DEG ||
      Math.abs(lng - lastLookup.lng) > MOVE_THRESHOLD_DEG
    );
  }

  async function reverseGeocode(lat, lng) {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat
      )}&lon=${encodeURIComponent(lng)}&accept-language=${encodeURIComponent(getLang())}`;
      const resp = await fetch(url, {
        headers: { Accept: "application/json" }
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      return data.display_name || t("geo_addr_na");
    } catch {
      return t("geo_addr_na");
    }
  }

  async function onSuccess({ coords }) {
    const { latitude: lat, longitude: lng, heading, accuracy } = coords;
    lastCoords = { lat, lng, heading, accuracy };
    setUserLocation({ lat, lng, accuracy });
    const ll = [lat, lng];

    if (!accuracyCircle) {
      accuracyCircle = L.circle(ll, {
        radius: Math.min(accuracy || 50, 5000),
        color: "#0284c7",
        weight: 1.5,
        fillColor: "#0284c7",
        fillOpacity: 0.12,
        interactive: false
      }).addTo(map);
    } else {
      accuracyCircle.setLatLng(ll);
      if (Number.isFinite(accuracy)) {
        accuracyCircle.setRadius(Math.min(accuracy, 5000));
      }
    }

    if (!deviceMarker) {
      deviceMarker = L.circleMarker(ll, {
        radius: 8,
        color: "#ffffff",
        weight: 3,
        fillColor: "#0284c7",
        fillOpacity: 1
      })
        .addTo(map)
        .bindPopup(buildPopupHtml(lat, lng, heading, accuracy, lastAddress))
        .openPopup();
    } else {
      deviceMarker.setLatLng(ll);
      deviceMarker.setPopupContent(
        buildPopupHtml(lat, lng, heading, accuracy, lastAddress)
      );
    }

    if (!hasCenteredOnce) {
      hasCenteredOnce = true;
      map.flyTo(ll, Math.max(map.getZoom(), 9), { duration: 0.75 });
    }

    if (movedEnough(lat, lng)) {
      lastLookup = { lat, lng };
      lastAddress = await reverseGeocode(lat, lng);
      if (deviceMarker) {
        deviceMarker.setPopupContent(
          buildPopupHtml(lat, lng, heading, accuracy, lastAddress)
        );
      }
    }
  }

  function onError(err) {
    console.warn("Geolocation error:", err);
    const keys = {
      1: "geo_err_denied",
      2: "geo_err_unavail",
      3: "geo_err_timeout"
    };
    showToast(t(keys[err.code] || "geo_err_generic"), "error");
    stop();
  }

  function start() {
    if (!navigator.geolocation) {
      showToast(t("geo_unsupported"), "error");
      return;
    }
    hasCenteredOnce = false;
    lastLookup = { lat: null, lng: null };
    lastAddress = null;

    watchId = navigator.geolocation.watchPosition(onSuccess, onError, {
      enableHighAccuracy: true,
      timeout: 30000,
      maximumAge: 10000
    });

    buttonEl.classList.add("is-active");
    buttonEl.setAttribute("aria-pressed", "true");
    showToast(t("geo_locating"), "info", 2200);
  }

  function stop() {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    if (deviceMarker) {
      map.removeLayer(deviceMarker);
      deviceMarker = null;
    }
    if (accuracyCircle) {
      map.removeLayer(accuracyCircle);
      accuracyCircle = null;
    }
    lastCoords = null;
    hasCenteredOnce = false;
    setUserLocation(null);
    buttonEl.classList.remove("is-active");
    buttonEl.setAttribute("aria-pressed", "false");
  }

  buttonEl.addEventListener("click", () => {
    if (watchId !== null) stop();
    else start();
  });

  subscribe("lang:changed", () => {
    if (deviceMarker && lastCoords) {
      deviceMarker.setPopupContent(
        buildPopupHtml(
          lastCoords.lat,
          lastCoords.lng,
          lastCoords.heading,
          lastCoords.accuracy,
          lastAddress
        )
      );
    }
  });

  return { start, stop };
}
