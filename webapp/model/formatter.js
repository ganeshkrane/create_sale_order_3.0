sap.ui.define([
  "sap/ui/core/format/NumberFormat",
  "sap/ui/core/Locale",
  "sap/base/strings/formatMessage"
], function (NumberFormat, Locale, formatMessage) {
  "use strict";

  var oZaLocale = new Locale("en-ZA");
  var oZaCurrencyFormat = NumberFormat.getCurrencyInstance({
    showMeasure: false,
    minFractionDigits: 2,
    maxFractionDigits: 2,
    groupingEnabled: true
  }, oZaLocale);
  var oZaFloatFormat = NumberFormat.getFloatInstance({
    minFractionDigits: 2,
    maxFractionDigits: 2,
    groupingEnabled: true
  }, oZaLocale);

  function toNumericValue(vValue) {
    if (vValue === undefined || vValue === null || vValue === "") {
      return 0;
    }
    if (typeof vValue === "number") {
      return isNaN(vValue) ? 0 : vValue;
    }
    var sRaw = String(vValue).replace(/[\s\u00a0]/g, "").trim();
    if (!sRaw) {
      return 0;
    }
    if (sRaw.indexOf(",") !== -1 && sRaw.indexOf(".") !== -1) {
      sRaw = sRaw.replace(/,/g, "");
    } else if (sRaw.indexOf(",") !== -1) {
      sRaw = sRaw.replace(",", ".");
    }
    var nParsed = Number(sRaw);
    return isNaN(nParsed) ? 0 : nParsed;
  }

  function formatSaCurrency(vValue) {
    var nVal = toNumericValue(vValue);
    if (oZaCurrencyFormat && typeof oZaCurrencyFormat.format === "function") {
      return oZaCurrencyFormat.format(nVal);
    }
    return oZaFloatFormat.format(nVal);
  }

  return {
    formatMessage: formatMessage,
    /**
     * Formats amounts using standard South African (en-ZA) currency number formatting without currency symbol
     */
    formatCurrency: function (fValue) {
      return formatSaCurrency(fValue);
    },

    /**
     * Maps address status to ValueState for ObjectStatus / ObjectMarker
     */
    addressStatusState: function (sStatus) {
      switch (sStatus) {
        case "EXISTING":
          return "Success";
        case "MODIFIED":
          return "Warning";
        case "NEW":
          return "Information";
        case "VERIFIED":
          return "Information";
        case "USED BEFORE":
          return "None";
        default:
          return "None";
      }
    },

    /**
     * Returns true if status is EXISTING
     */
    isExistingStatus: function (sStatus) {
      return sStatus === "EXISTING";
    },

    /**
     * Quantity multiplier string for display
     */
    formatQtyMultiplier: function (nQty, fPrice) {
      if (!nQty || !fPrice) return "";
      return nQty + " × " + formatSaCurrency(fPrice);
    },

    /**
     * Formats amount without currency symbol using standard SA (en-ZA) currency formatting
     */
    formatPriceOnly: function (fValue) {
      return formatSaCurrency(fValue);
    },

    /**
     * Formats amount with ZAR "R " prefix using standard SA (en-ZA) currency formatting
     */
    formatRandCurrency: function (fValue) {
      return "R " + formatSaCurrency(fValue);
    },

    /**
     * Formats total amount preferring totalWithDelivery when defined
     */
    formatRandTotalFallback: function (vTotalWithDelivery, vTotal) {
      var vSelected = (vTotalWithDelivery !== undefined && vTotalWithDelivery !== null && vTotalWithDelivery !== "")
        ? vTotalWithDelivery
        : (vTotal || 0);
      return "R " + formatSaCurrency(vSelected);
    },

    /**
     * Formats primary amount or fallback amount with "R " prefix using SA (en-ZA) currency formatting
     */
    formatRandFallback: function (vPrimary, vFallback) {
      var nPrimary = toNumericValue(vPrimary);
      var vSelected = (vPrimary !== undefined && vPrimary !== null && vPrimary !== "" && nPrimary !== 0)
        ? vPrimary
        : (vFallback || 0);
      return "R " + formatSaCurrency(vSelected);
    },

    /**
     * Formats quantity with 3 decimal places (e.g. 870.000)
     */
    formatQtyDecimal: function (nQty) {
      if (nQty === undefined || nQty === null || isNaN(nQty)) {
        return "1.000";
      }
      return Number(nQty).toFixed(3);
    },

    /**
     * Maps sourcing state to icon
     */
    sourcingStatusIcon: function (sState) {
      switch (sState) {
        case "Success":
          return "sap-icon://sys-enter-2";
        case "Warning":
          return "sap-icon://alert";
        case "Error":
          return "sap-icon://error";
        case "Information":
          return "sap-icon://information";
        default:
          return "sap-icon://shipping-status";
      }
    },

    /**
     * Maps article status to badge state
     */
    articleStatusState: function (sStatus) {
      if (sStatus === "M") {
        return "Information";
      } else if (sStatus === "Not M") {
        return "Warning";
      } else if (sStatus === "NLAG") {
        return "None";
      }
      return "None";
    },

    /**
     * Formats stock display text from inStock and articleAvailQty
     */
    formatStockText: function (sInStock, sAvailQty) {
      var fnText = (this && typeof this.getText === "function") ? this.getText.bind(this) : null;
      var sInStockLabel = fnText ? fnText("inStockText") : "In Stock";
      var sOutOfStockLabel = fnText ? fnText("outOfStockText") : "Out of Stock";
      var fnQtyEa = function (sNum) {
        return fnText ? fnText("qtyEaFormat", [sNum]) : (sNum + " EA");
      };

      var sStock = (sInStock !== undefined && sInStock !== null ? String(sInStock) : "").trim();
      var sQty = (sAvailQty !== undefined && sAvailQty !== null ? String(sAvailQty) : "").trim();

      if (sStock) {
        if (/^-?\d+(\.\d+)?$/.test(sStock)) {
          return fnQtyEa(sStock);
        }
        var sUpper = sStock.toUpperCase();
        if (sUpper === "Y" || sUpper === "X" || sUpper === "TRUE") {
          return sQty ? fnQtyEa(sQty) : sInStockLabel;
        }
        if (sUpper === "N" || sUpper === "FALSE") {
          return sOutOfStockLabel;
        }
        return sStock;
      }

      if (sQty) {
        if (/^-?\d+(\.\d+)?$/.test(sQty)) {
          return fnQtyEa(sQty);
        }
        return sQty;
      }

      return sInStockLabel;
    },

    /**
     * Maps stock availability (text like In-Stock/Out of Stock or numeric qty) to ValueState
     */
    formatStockState: function (sInStock, sAvailQty) {
      var sStock = (sInStock !== undefined && sInStock !== null ? String(sInStock) : "").trim().toLowerCase();
      var sQtyClean = (sAvailQty !== undefined && sAvailQty !== null ? String(sAvailQty) : "").replace(/,/g, "").trim();
      var nQty = parseFloat(sQtyClean);

      if (sStock) {
        if (/^-?\d+(\.\d+)?$/.test(sStock)) {
          return parseFloat(sStock) > 0 ? "Success" : "Error";
        }
        if (
          sStock.indexOf("out") !== -1 ||
          sStock.indexOf("no stock") !== -1 ||
          sStock.indexOf("unavail") !== -1 ||
          sStock === "n" ||
          sStock === "no" ||
          sStock === "false"
        ) {
          return "Error";
        }
        if (
          sStock.indexOf("in-stock") !== -1 ||
          sStock.indexOf("in stock") !== -1 ||
          sStock.indexOf("instock") !== -1 ||
          sStock.indexOf("avail") !== -1 ||
          sStock === "y" ||
          sStock === "yes" ||
          sStock === "x" ||
          sStock === "true"
        ) {
          return "Success";
        }
      }

      if (!isNaN(nQty)) {
        return nQty > 0 ? "Success" : "Error";
      }

      return "Error";
    },

    /**
     * Maps sourcing state to status color hex for status flag / color icon
     */
    sourcingStatusColor: function (sState) {
      switch (sState) {
        case "Success":
          return "#107e3e";
        case "Warning":
          return "#e9730c";
        case "Error":
          return "#bb0000";
        case "Information":
          return "#0070f2";
        default:
          return "#6a6d70";
      }
    }
  };
});
