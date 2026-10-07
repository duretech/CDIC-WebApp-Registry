import Highcharts from "highcharts";
import exportingModule from "highcharts/modules/exporting";

const initExporting = exportingModule.default || exportingModule;
if (typeof initExporting === "function") {
  initExporting(Highcharts);
}

export function getHighchartsLang(t) {
  return {
    contextButtonTitle: t("Chart context menu"),
    exitFullscreen: t("Exit from full screen"),
    viewFullscreen: t("View in full screen"),
  };
}

export function setHighchartsLanguage(t) {
  Highcharts.setOptions({
    lang: getHighchartsLang(t),
  });
}

export function refreshHighchartsLanguage(t) {
  const lang = getHighchartsLang(t);
  Highcharts.setOptions({ lang });

  (Highcharts.charts || []).forEach((chart) => {
    if (!chart || typeof chart.update !== "function") {
      return;
    }
    try {
      chart.update({ lang }, false);
      chart.isDirtyExporting = true;
      if (typeof chart.renderExporting === "function") {
        chart.renderExporting();
      }
    } catch (error) {
      console.error("Unable to apply chart translations", error);
    }
  });
}
