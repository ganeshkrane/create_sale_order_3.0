sap.ui.define([
  "sap/ui/core/mvc/Controller",
  "sap/ui/core/routing/History",
  "sap/ui/core/Fragment",
  "sap/m/MessageToast",
  "sap/m/MessageBox",
  "sap/ui/salesorder/store/model/formatter"
], function (Controller, History, Fragment, MessageToast, MessageBox, formatter) {
  "use strict";

  return Controller.extend("sap.ui.salesorder.store.controller.BaseController", {
    formatter: formatter,

    getRouter: function () {
      return this.getOwnerComponent().getRouter();
    },

    getModel: function (sName) {
      return this.getView().getModel(sName) || this.getOwnerComponent().getModel(sName);
    },

    setModel: function (oModel, sName) {
      return this.getView().setModel(oModel, sName);
    },

    getResourceBundle: function () {
      var oComp = this.getOwnerComponent && this.getOwnerComponent();
      var oModel = (oComp && oComp.getModel("i18n")) || (this.getView && this.getView() && this.getView().getModel("i18n"));
      return oModel && typeof oModel.getResourceBundle === "function" ? oModel.getResourceBundle() : null;
    },

    getText: function (sKey, aArgs) {
      var oBundle = this.getResourceBundle();
      return oBundle && typeof oBundle.getText === "function" ? oBundle.getText(sKey, aArgs) : sKey;
    },

    navTo: function (sName, oParameters, bReplace) {
      this.getRouter().navTo(sName, oParameters, bReplace);
    },

    onNavBack: function () {
      var oHistory = History.getInstance();
      var sPreviousHash = oHistory.getPreviousHash();

      if (sPreviousHash !== undefined) {
        window.history.go(-1);
      } else {
        this.getRouter().navTo("launchpad", {}, true);
      }
    },

    /**
     * Recalculate totals in appState model
     */
    recalculateTotals: function () {
      var oAppState = this.getModel("appState");
      var aItems = oAppState.getProperty("/cart") || [];
      var fGrossSum = 0;
      var fDiscountSum = 0;

      aItems.forEach(function (item) {
        if (!item.qty || item.qty < 1) {
          item.qty = item.targetQty && item.targetQty >= 1 ? item.targetQty : 1;
        }
        var fLineGross = item.qty * (item.netPrice || 0);
        var fLineDiscount = 0;
        if (item.discountPct > 0) {
          fLineDiscount = fLineGross * (item.discountPct / 100);
        }
        item.netValue = +(fLineGross - fLineDiscount).toFixed(2);
        item.targetQty = item.qty;
        item.pricePerUnit = item.netPrice;
        item.itemPrice = item.netValue;
        fGrossSum += fLineGross;
        fDiscountSum += fLineDiscount;
      });

      var fItemsGross = +(fGrossSum - fDiscountSum).toFixed(2);
      var fVat = Number(oAppState.getProperty("/pricing/backendVat") || 0);
      var fDelivery = Number(oAppState.getProperty("/pricing/backendDeliveryFee") || 0);
      var fNetValue = fItemsGross;
      var fTotal = +(fItemsGross + fVat + fDelivery).toFixed(2);

      oAppState.setProperty("/cart", aItems.slice());
      oAppState.setProperty("/cartCount", aItems.length);
      oAppState.setProperty("/pricing/netValue", fNetValue);
      oAppState.setProperty("/pricing/discounts", -fDiscountSum);
      oAppState.setProperty("/pricing/vat", fVat);
      oAppState.setProperty("/pricing/deliveryFee", fDelivery);
      oAppState.setProperty("/pricing/total", fTotal);
      oAppState.setProperty("/pricing/totalWithDelivery", fTotal);
      oAppState.refresh(true);
    },

    /**
     * Map internal application address object to the external plugin's address contract
     */
    _mapToPluginAddress: function (oAddr, sAddressType) {
      if (!oAddr) {
        return null;
      }
      var sStreetNumber = oAddr.streetNumber || "";
      var sStreetName = oAddr.streetName || "";
      if (!sStreetNumber && oAddr.street) {
        var match = (oAddr.street + "").match(/^(\d+[\w-]*)\s+(.*)$/);
        if (match) {
          sStreetNumber = match[1];
          sStreetName = match[2];
        } else {
          sStreetName = oAddr.street;
        }
      }

      if (!sStreetNumber && !sStreetName && !oAddr.suburb && !oAddr.city && !oAddr.postalCode && !oAddr.province && !oAddr.region) {
        return null;
      }

      return {
        addressType: sAddressType,
        dwellingType: oAddr.dwellingType || "HOUSE",
        addressLabel: oAddr.addressLabel || "",
        businessName: oAddr.businessName || "",
        suiteFloor: oAddr.suiteFloor || "",
        unitNumber: oAddr.unitNumber || "",
        building: oAddr.building || "",
        complexName: oAddr.complexName || "",
        streetNumber: sStreetNumber || "",
        streetName: sStreetName || "",
        suburb: oAddr.suburb || oAddr.city || "",
        city: oAddr.city || "",
        province: oAddr.province || oAddr.region || "",
        postalCode: oAddr.postalCode || "",
        country: (function (sCountry) {
          var sTrimmed = String(sCountry || "").trim();
          if (!sTrimmed || sTrimmed.toLowerCase() === "south africa") {
            return "ZA";
          }
          return sTrimmed;
        })(oAddr.country),
        latitude: oAddr.latitude || "",
        longitude: oAddr.longitude || "",
        alternativeNumber: oAddr.alternativeNumber || ""
      };
    },

    /**
     * Map external plugin response to internal address state format
     */
    _mapFromPluginResponse: function (response) {
      if (!response) {
        return null;
      }
      var oAddr = response.address || {};
      var aFormattedParts = [];
      if (oAddr.businessName) {
        aFormattedParts.push(oAddr.businessName);
      }
      var sUnitComplex = [oAddr.unitNumber, oAddr.complexName || oAddr.building].filter(Boolean).join(" ");
      if (sUnitComplex) {
        aFormattedParts.push(sUnitComplex);
      }
      if (oAddr.suiteFloor) {
        aFormattedParts.push(this.getText("floorPrefixFormat", [oAddr.suiteFloor]));
      }
      var sStreet = [oAddr.streetNumber, oAddr.streetName].filter(Boolean).join(" ");
      if (sStreet) {
        aFormattedParts.push(sStreet);
      }
      if (oAddr.suburb) {
        aFormattedParts.push(oAddr.suburb);
      }
      var sCityProvZip = [oAddr.city, oAddr.province, oAddr.postalCode].filter(Boolean).join(", ");
      if (sCityProvZip) {
        aFormattedParts.push(sCityProvZip);
      }
      var sFormatted = aFormattedParts.join(", ") || (sStreet + ", " + (oAddr.city || "") + " " + (oAddr.postalCode || ""));

      var sIndicator = response.indicator || "EXISTING";
      var sState = "Success";
      if (sIndicator === "NEW") {
        sState = "Information";
      } else if (sIndicator === "MODIFIED") {
        sState = "Warning";
      }

      var fnPickCoord = function (aCandidates) {
        for (var i = 0; i < aCandidates.length; i++) {
          var v = aCandidates[i];
          if (typeof v === "function") {
            try { v = v(); } catch (_e) { v = ""; }
          }
          if (v !== undefined && v !== null && String(v).trim() !== "") {
            return String(v).trim();
          }
        }
        return "";
      };
      var vLat = fnPickCoord([
        oAddr.latitude,
        oAddr.lat,
        oAddr.coordinates && (oAddr.coordinates.lat !== undefined ? oAddr.coordinates.lat : oAddr.coordinates.latitude),
        oAddr.location && (oAddr.location.lat !== undefined ? oAddr.location.lat : oAddr.location.latitude),
        oAddr.geo && (oAddr.geo.lat !== undefined ? oAddr.geo.lat : oAddr.geo.latitude),
        response.pin && (response.pin.lat !== undefined ? response.pin.lat : response.pin.latitude),
        response.coordinates && (response.coordinates.lat !== undefined ? response.coordinates.lat : response.coordinates.latitude),
        response.location && (response.location.lat !== undefined ? response.location.lat : response.location.latitude),
        response.geometry && response.geometry.location && response.geometry.location.lat,
        response.latitude,
        response.lat
      ]);
      var vLng = fnPickCoord([
        oAddr.longitude,
        oAddr.lng,
        oAddr.lon,
        oAddr.coordinates && (oAddr.coordinates.lng !== undefined ? oAddr.coordinates.lng : (oAddr.coordinates.longitude !== undefined ? oAddr.coordinates.longitude : oAddr.coordinates.lon)),
        oAddr.location && (oAddr.location.lng !== undefined ? oAddr.location.lng : (oAddr.location.longitude !== undefined ? oAddr.location.longitude : oAddr.location.lon)),
        oAddr.geo && (oAddr.geo.lng !== undefined ? oAddr.geo.lng : (oAddr.geo.longitude !== undefined ? oAddr.geo.longitude : oAddr.geo.lon)),
        response.pin && (response.pin.lng !== undefined ? response.pin.lng : (response.pin.longitude !== undefined ? response.pin.longitude : response.pin.lon)),
        response.coordinates && (response.coordinates.lng !== undefined ? response.coordinates.lng : (response.coordinates.longitude !== undefined ? response.coordinates.longitude : response.coordinates.lon)),
        response.location && (response.location.lng !== undefined ? response.location.lng : (response.location.longitude !== undefined ? response.location.longitude : response.location.lon)),
        response.geometry && response.geometry.location && response.geometry.location.lng,
        response.longitude,
        response.lng,
        response.lon
      ]);

      return {
        street: sStreet,
        streetNumber: oAddr.streetNumber || "",
        streetName: oAddr.streetName || "",
        businessName: oAddr.businessName || "",
        unitNumber: oAddr.unitNumber || "",
        building: oAddr.building || "",
        complexName: oAddr.complexName || "",
        suiteFloor: oAddr.suiteFloor || "",
        suburb: oAddr.suburb || "",
        city: oAddr.city || "",
        region: oAddr.province || "",
        province: oAddr.province || "",
        postalCode: oAddr.postalCode || "",
        country: oAddr.country || "ZA",
        dwellingType: oAddr.dwellingType || "HOUSE",
        latitude: vLat !== "" ? String(vLat).trim() : "",
        longitude: vLng !== "" ? String(vLng).trim() : "",
        formatted: sFormatted,
        status: sIndicator,
        statusText: sIndicator,
        statusState: sState,
        deliveryPartner: response.deliveryPartner || null,
        order: response.order || null,
        score: response.score || null,
        scoreString: response.score ? response.score.scoreString : "",
        capturedAt: response.capturedAt || "",
        rawCaptureResponse: response
      };
    },

    _getGoogleMapsApiKey: function () {
      var oRuntimeConfig = (typeof window !== "undefined" && window.PLAddressCaptureConfig) || {};
      var oRuntimeGoogle = oRuntimeConfig.google || {};
      return (typeof oRuntimeGoogle.apiKey === "string" && oRuntimeGoogle.apiKey.trim())
        ? oRuntimeGoogle.apiKey.trim()
        : "AIzaSyCnEG4pMGGwa0d_2lANmkmhh8mIRxhT_po";
    },

    _geocodeAddressCoordinates: function (oAddr) {
      var sQuery = "";
      if (oAddr && typeof oAddr === "object") {
        sQuery = String(oAddr.formatted || "").trim();
        if (!sQuery) {
          sQuery = [
            oAddr.street || [oAddr.streetNumber, oAddr.streetName].filter(Boolean).join(" "),
            oAddr.suburb,
            oAddr.city,
            oAddr.region || oAddr.province || oAddr.state,
            oAddr.postalCode,
            oAddr.country
          ].filter(Boolean).join(", ");
        }
      }
      if (!sQuery) {
        return Promise.resolve({ latitude: "", longitude: "" });
      }

      var sApiKey = this._getGoogleMapsApiKey();
      return new Promise(function (resolve) {
        if (typeof window !== "undefined" && window.google && window.google.maps && typeof window.google.maps.Geocoder === "function") {
          try {
            var oGeocoder = new window.google.maps.Geocoder();
            oGeocoder.geocode({ address: sQuery, region: "ZA" }, function (aResults, sStatus) {
              if (sStatus === "OK" && Array.isArray(aResults) && aResults[0] && aResults[0].geometry && aResults[0].geometry.location) {
                var oLoc = aResults[0].geometry.location;
                resolve({
                  latitude: String(typeof oLoc.lat === "function" ? oLoc.lat() : oLoc.lat),
                  longitude: String(typeof oLoc.lng === "function" ? oLoc.lng() : oLoc.lng)
                });
                return;
              }
              resolve({ latitude: "", longitude: "" });
            });
            return;
          } catch (_e) {
            // fall through to REST Geocoding API
          }
        }

        if (!sApiKey || typeof fetch !== "function") {
          resolve({ latitude: "", longitude: "" });
          return;
        }
        var sUrl = "https://maps.googleapis.com/maps/api/geocode/json?address=" + encodeURIComponent(sQuery) + "&region=za&key=" + encodeURIComponent(sApiKey);
        fetch(sUrl)
          .then(function (oResp) { return oResp.json(); })
          .then(function (oJson) {
            var oLoc = oJson && oJson.status === "OK" && Array.isArray(oJson.results) && oJson.results[0] &&
              oJson.results[0].geometry && oJson.results[0].geometry.location;
            if (oLoc && oLoc.lat !== undefined && oLoc.lng !== undefined) {
              resolve({
                latitude: String(oLoc.lat),
                longitude: String(oLoc.lng)
              });
              return;
            }
            resolve({ latitude: "", longitude: "" });
          })
          .catch(function () {
            resolve({ latitude: "", longitude: "" });
          });
      });
    },

    /**
     * Address validation plugin helper dialog
     * Integrates external @pepkor-lifestyle/address-capture modal plugin
     */
    openAddressValidationDialog: function (sAddressType, fnCallback, oCustomParams) {
      var that = this;
      var oAppState = this.getModel("appState");
      var oCustomer = (oAppState && oAppState.getProperty("/customer")) || {};
      var oWizardModel = this.getView() && this.getView().getModel("wizardModel");
      var bIsNewCustomer = (oWizardModel && oWizardModel.getProperty("/isCreatingNewCustomer")) ||
                           (oCustomParams && oCustomParams.isNewCustomer);

      // 1. Determine addressType ("DEFAULT" or "DELIVERY")
      var sNormType = "DELIVERY";
      var sLowerType = (sAddressType || "").toLowerCase();
      if (sLowerType.indexOf("billing") !== -1 || sLowerType.indexOf("default") !== -1) {
        sNormType = "DEFAULT";
      }

      // 2. Determine partner
      // As per Fiori Integration Guide Scenario 1a: for new customer, partner is null
      var sPartner = null;
      if (oCustomParams && oCustomParams.partner !== undefined) {
        sPartner = oCustomParams.partner;
      } else if (bIsNewCustomer) {
        sPartner = null;
      } else {
        sPartner = oCustomer.bpNumber || null;
      }

      // 3. Determine deliveryPartner
      // As per Fiori Integration Guide Scenario 1a & 1b: deliveryPartner is null
      var sDeliveryPartner = null;
      if (oCustomParams && oCustomParams.deliveryPartner !== undefined) {
        sDeliveryPartner = oCustomParams.deliveryPartner;
      } else if (bIsNewCustomer || sNormType === "DEFAULT") {
        sDeliveryPartner = null;
      } else if (sNormType === "DELIVERY") {
        sDeliveryPartner = (oAppState && oAppState.getProperty("/delivery/deliveryPartner")) || null;
      }

      // 4. Determine address passed in
      // As per Fiori Integration Guide Scenario 1a: for new customer, address is null
      var oPassAddress = null;
      if (oCustomParams && oCustomParams.address !== undefined) {
        oPassAddress = oCustomParams.address;
      } else if (bIsNewCustomer) {
        oPassAddress = null;
      } else if (sNormType === "DEFAULT") {
        var oCustAddr = oCustomer.address;
        if (oCustAddr && (oCustAddr.street || oCustAddr.streetName || oCustAddr.city)) {
          oPassAddress = oCustAddr;
        }
      } else {
        // Delivery / Ship-To
        var oDelAddr = oAppState && (sLowerType.indexOf("ship-to") !== -1
          ? oAppState.getProperty("/delivery/differentAddress")
          : oAppState.getProperty("/delivery/deliveryAddress"));
        if (oDelAddr && (oDelAddr.street || oDelAddr.streetName || oDelAddr.city)) {
          oPassAddress = oDelAddr;
        }
      }

      var oFormattedAddressPayload = oPassAddress ? this._mapToPluginAddress(oPassAddress, sNormType) : null;

      var oRequest = {
        partner: sPartner,
        deliveryPartner: sDeliveryPartner,
        addressType: sNormType,
        address: oFormattedAddressPayload,
        display: "modal"
      };

      var oRuntimeConfig = (typeof window !== "undefined" && window.PLAddressCaptureConfig) || {};
      var oRuntimeGoogle = oRuntimeConfig.google || {};
      var oRuntimeAfrigis = oRuntimeConfig.afrigis || {};
      var oRuntimeEndpoints = oRuntimeConfig.endpoints || {};

      var oConfig = {
        google: {
          apiKey: this._getGoogleMapsApiKey(),
          mapId: oRuntimeGoogle.mapId || "79af1c2c1b7539a01cf87bb2",
          countries: Array.isArray(oRuntimeGoogle.countries) && oRuntimeGoogle.countries.length ? oRuntimeGoogle.countries : ["ZA"]
        },
        afrigis: {
          baseUrl: oRuntimeAfrigis.baseUrl || "https://afrigis.services"
        },
        endpoints: {
          customerAddresses: oRuntimeEndpoints.customerAddresses || "https://api.amperity.pepkor.co.za/addresses"
        },
        auth: oRuntimeConfig.auth || {
          afrigis: {
            getToken: function () {
              return Promise.resolve({
                token: "mock-afrigis-token",
                expiresAt: Date.now() + 3600000,
                apiKey: "mock-afrigis-api-key"
              });
            }
          }
        },
        features: {
          weekendDelivery: true
        },
        request: oRequest
      };

      var fnMount = function () {
        if (!window.PLAddressCapture || typeof window.PLAddressCapture.mount !== "function") {
          console.error("PLAddressCapture library is not loaded on window.");
          MessageToast.show(that.getText("addressCaptureLoadError"));
          return;
        }

        // 1. Somewhere to mount. For a modal, an empty element on the page is enough;
        //    the library draws its own overlay.
        var host = document.createElement("div");
        host.className = "plac-container-host";
        document.body.appendChild(host);

        var instance = null;

        var fnCleanup = function () {
          if (instance && typeof instance.destroy === "function") {
            try {
              instance.destroy();
            } catch (err) {
              console.warn("Error destroying PLAddressCapture instance", err);
            }
          }
          if (host && host.parentNode) {
            host.parentNode.removeChild(host);
          }
        };

        // 2. Listen before mounting
        host.addEventListener("ac:submit", function (e) {
          var response = e.detail;
          fnCleanup();
          var oMapped = that._mapFromPluginResponse(response);
          if (typeof fnCallback === "function") {
            fnCallback(oMapped, response);
          }
        });

        host.addEventListener("ac:cancel", function () {
          fnCleanup();
          MessageToast.show(that.getText("addressCaptureCancelled"));
        });

        host.addEventListener("ac:error", function (e) {
          var oDetail = (e && e.detail) || {};
          console.warn("PLAddressCapture error:", oDetail);

          // Only tear down the modal when config validation prevented it from rendering
          if (oDetail.code === "INVALID_CONFIG") {
            fnCleanup();
            MessageToast.show(that.getText("addressCaptureConfigError", [oDetail.message || that.getText("addressCaptureInvalidConfig")]));
            return;
          }

          // When no Google Maps key is provided, keep the real plugin modal open cleanly
          if (oDetail.code === "MAPS_LOAD_FAILED" && (!oConfig.google || !String(oConfig.google.apiKey || "").trim())) {
            return;
          }
        });

        // 3. Mount with config and the request
        try {
          instance = window.PLAddressCapture.mount(host, oConfig);
        } catch (mErr) {
          console.error("Failed to mount PLAddressCapture:", mErr);
          fnCleanup();
          MessageToast.show(that.getText("addressCaptureInitError"));
        }
      };

      if (!window.PLAddressCapture) {
        var sFallbackUrl = (typeof sap !== "undefined" && sap.ui && sap.ui.require && typeof sap.ui.require.toUrl === "function")
          ? sap.ui.require.toUrl("sap/ui/salesorder/store/utils/address-capture.iife.js")
          : "./utils/address-capture.iife.js";
        var script = document.createElement("script");
        script.src = sFallbackUrl;
        script.onload = fnMount;
        script.onerror = function () {
          console.error("Failed to dynamically load address capture script:", sFallbackUrl);
          MessageToast.show(that.getText("addressCaptureScriptLoadError"));
        };
        document.head.appendChild(script);
      } else {
        fnMount();
      }
    },

    onSelectAddressItem: function (oEvent) {
      // Legacy stub
    },

    onConfirmAddressDialog: function (oEvent) {
      // Legacy stub
    },

    onCancelAddressDialog: function () {
      // Legacy stub
    },

    /**
     * Cart Tabs: switch between Sales and Conditions
     */
    onCartTabSelect: function (oEvent) {
      var sKey = oEvent.getParameter("key") || oEvent.getSource().getSelectedKey();
      this.getModel("appState").setProperty("/cartTab", sKey);
    },

    /**
     * Add new row to Conditions table
     */
    onAddConditionRow: function () {
      var oAppState = this.getModel("appState");
      var aConditions = oAppState.getProperty("/conditions") || [];
      aConditions.push({
        id: "cond-" + Date.now(),
        conditionType: "",
        amount: "",
        per: "1 EA",
        value: ""
      });
      oAppState.setProperty("/conditions", aConditions);
      MessageToast.show(this.getText("conditionRowAddedToast"));
    },

    /**
     * Delete row from Conditions table
     */
    onDeleteConditionRow: function (oEvent) {
      var oContext = oEvent.getSource().getBindingContext("appState");
      if (!oContext) {
        return;
      }
      var sPath = oContext.getPath();
      var iIndex = parseInt(sPath.split("/").pop(), 10);
      var oAppState = this.getModel("appState");
      var aConditions = oAppState.getProperty("/conditions") || [];
      aConditions.splice(iIndex, 1);
      oAppState.setProperty("/conditions", aConditions);
      MessageToast.show(this.getText("conditionRowDeletedToast"));
    },

    /**
     * Extract backend error message from an OData entity payload (HTTP 200 or parsed JSON)
     */
    _extractBackendEntityError: function (oData, sDefaultMsg) {
      var oPayload = (oData && oData.d && typeof oData.d === "object") ? oData.d : oData;
      if (!oPayload || typeof oPayload !== "object") {
        return "";
      }

      var sRawType = String(
        oPayload.Messagetype || oPayload.messagetype || oPayload.MessageType ||
        oPayload.msgtype || oPayload.MsgType || oPayload.Msgtype ||
        oPayload.msg || oPayload.Msg || oPayload.MSG ||
        oPayload.type || oPayload.Type || ""
      ).trim();
      var sTypeUpper = sRawType.toUpperCase();

      var sErrorField = (typeof oPayload.error === "string") ? oPayload.error.trim() : "";
      var bHasMeaningfulErrorField = !!sErrorField && !/^(false|no|n|none|0|ok|success)$/i.test(sErrorField);

      var sMsgText = String(
        oPayload.Messagetext || oPayload.messagetext || oPayload.MessageText ||
        oPayload.msgtext || oPayload.Msgtext || oPayload.MsgText || oPayload.MSGTEXT ||
        (bHasMeaningfulErrorField ? sErrorField : "") ||
        oPayload.message || oPayload.Message || ""
      ).trim();

      var bIsExplicitSuccess = /^(S|I|OK|SUCCESS|SUCCEEDED|DONE|UPDATED|CREATED)$/.test(sTypeUpper);
      var bIsExplicitError = /^(E|A|X|ERR|ERROR|FAIL|FAILED)$/.test(sTypeUpper);

      if (bIsExplicitError) {
        return sMsgText || (sRawType.length > 1 ? sRawType : "") || sDefaultMsg || this.getText("odataGenericError");
      }
      if (!bIsExplicitSuccess && sRawType && sRawType.length > 1) {
        return sMsgText || sRawType;
      }
      if (!sRawType && sMsgText && !/^(success|updated|created|ok|address updated|address created)/i.test(sMsgText)) {
        return sMsgText;
      }
      if (bHasMeaningfulErrorField) {
        return sErrorField;
      }
      if (oPayload.error && typeof oPayload.error === "object") {
        if (typeof oPayload.error.message === "string" && oPayload.error.message.trim()) {
          return oPayload.error.message.trim();
        }
        if (oPayload.error.message && oPayload.error.message.value) {
          return String(oPayload.error.message.value).trim();
        }
      }
      return "";
    },

    /**
     * Extract error message from SAP OData v2 error object
     */
    _extractODataErrorMessage: function (oError, sDefaultMsg) {
      var sFallback = sDefaultMsg || this.getText("odataGenericError");
      if (!oError) {
        return sFallback;
      }
      if (typeof oError === "string") {
        return oError;
      }

      var sBody = oError.responseText || (oError.response && (oError.response.body || oError.response.responseText)) || "";
      if (sBody && typeof sBody === "string") {
        var sTrimmed = sBody.trim();
        if (sTrimmed.charAt(0) === "{") {
          try {
            var oParsed = JSON.parse(sTrimmed);
            var sEntityErr = this._extractBackendEntityError(oParsed, "");
            if (sEntityErr) {
              return sEntityErr;
            }
            var oErr = oParsed.error || oParsed;
            if (oErr.innererror && Array.isArray(oErr.innererror.errordetails) && oErr.innererror.errordetails.length > 0) {
              var aMsgs = [];
              oErr.innererror.errordetails.forEach(function (d) {
                var sDetail = d && d.message ? String(d.message).trim() : "";
                if (sDetail && aMsgs.indexOf(sDetail) === -1) {
                  aMsgs.push(sDetail);
                }
              });
              if (aMsgs.length > 0) {
                return aMsgs.join("\n");
              }
            }
            if (oErr.message) {
              if (typeof oErr.message === "string") {
                return oErr.message;
              }
              if (oErr.message.value) {
                return oErr.message.value;
              }
            }
          } catch (e) {
            // ignore JSON parse failure
          }
        } else if (sTrimmed.charAt(0) === "<") {
          var aXmlMatches = [];
          var oXmlRegex = /<message[^>]*>([\s\S]*?)<\/message>/gi;
          var oXmlMatch;
          while ((oXmlMatch = oXmlRegex.exec(sTrimmed)) !== null) {
            var sXmlMsg = oXmlMatch[1] ? oXmlMatch[1].trim() : "";
            if (sXmlMsg && aXmlMatches.indexOf(sXmlMsg) === -1) {
              aXmlMatches.push(sXmlMsg);
            }
          }
          if (aXmlMatches.length > 0) {
            return aXmlMatches.join("\n");
          }
        }
        if (sTrimmed && sTrimmed.indexOf("<html") === -1 && sTrimmed.indexOf("<!DOCTYPE") === -1) {
          return sTrimmed;
        }
      }

      if (oError.message) {
        return oError.message;
      }
      if (oError.statusText) {
        return oError.statusText;
      }
      return sFallback;
    },

    /**
     * Display backend OData error message in a MessageBox
     */
    _showBackendError: function (oError, sTitle) {
      var sMsg = this._extractODataErrorMessage(oError);
      MessageBox.error(sMsg, {
        title: sTitle || this.getText("backendErrorTitle")
      });
    }
  });
});
