sap.ui.define([
  "sap/ui/salesorder/store/controller/BaseController",
  "sap/ui/model/Filter",
  "sap/ui/model/FilterOperator",
  "sap/ui/salesorder/store/model/formatter",
  "sap/m/MessageToast"
], function (BaseController, Filter, FilterOperator, formatter, MessageToast) {
  "use strict";

  return BaseController.extend("sap.ui.salesorder.store.controller.SalesOrderList", {
    formatter: formatter,

    onInit: function () {
      var oRouter = this.getRouter();
      if (oRouter) {
        oRouter.getRoute("salesOrderList").attachPatternMatched(this._onRouteMatched, this);
      }
    },

    _onRouteMatched: function () {
      var oSalesOrdersModel = this.getOwnerComponent() && this.getOwnerComponent().getModel("salesOrders");
      var sSearchQuery = oSalesOrdersModel ? String(oSalesOrdersModel.getProperty("/filters/searchQuery") || "").trim() : "";
      var sActiveFilter = (this._sActiveBackendOrderFilter && this._sActiveBackendOrderFilter === sSearchQuery) ? sSearchQuery : "";
      this._reloadOrders(sActiveFilter);
    },

    _getSalesOrderManageODataModel: function () {
      var oOwner = this.getOwnerComponent();
      var oModel = this.getView().getModel("ZSD_SALESORDER_MANAGE_SRV") ||
                   (oOwner && oOwner.getModel("ZSD_SALESORDER_MANAGE_SRV")) ||
                   this.getView().getModel("articleOData") ||
                   (oOwner && oOwner.getModel("articleOData")) ||
                   sap.ui.getCore().getModel("ZSD_SALESORDER_MANAGE_SRV") ||
                   sap.ui.getCore().getModel("articleOData");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZSD_SALESORDER_MANAGE_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        this.getView().setModel(oModel, "ZSD_SALESORDER_MANAGE_SRV");
        if (oOwner) {
          oOwner.setModel(oModel, "ZSD_SALESORDER_MANAGE_SRV");
        }
      }
      return oModel;
    },

    _formatODataDate: function (vDate) {
      if (!vDate) {
        return "";
      }
      var aMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      var dParsed = null;

      if (vDate instanceof Date) {
        dParsed = vDate;
      } else {
        var sVal = String(vDate).trim();
        var oEdmMatch = sVal.match(/^\/Date\((\d+)/);
        var oCompactMatch = sVal.match(/^(\d{4})(\d{2})(\d{2})$/);
        var oIsoMatch = sVal.match(/^(\d{4})-(\d{2})-(\d{2})/);

        if (oEdmMatch) {
          dParsed = new Date(parseInt(oEdmMatch[1], 10));
        } else if (oCompactMatch) {
          dParsed = new Date(parseInt(oCompactMatch[1], 10), parseInt(oCompactMatch[2], 10) - 1, parseInt(oCompactMatch[3], 10));
        } else if (oIsoMatch) {
          dParsed = new Date(parseInt(oIsoMatch[1], 10), parseInt(oIsoMatch[2], 10) - 1, parseInt(oIsoMatch[3], 10));
        } else {
          return sVal;
        }
      }

      if (dParsed && !isNaN(dParsed.getTime())) {
        return dParsed.getDate() + " " + aMonths[dParsed.getMonth()] + " " + dParsed.getFullYear();
      }
      return String(vDate);
    },

    _mapODataSalesOrder: function (oRaw, mLocalByNo) {
      var sSoNo = String(oRaw.SalesOrderNumber || oRaw.salesOrderNo || "").trim();
      var oLocal = (sSoNo && mLocalByNo[sSoNo]) ? mLocalByNo[sSoNo] : {};

      var sOrderType = String(oRaw.SalesOrdType || "").trim();
      var sSodespRaw = String(oRaw.SODESP || "").trim();
      var sSodespUpper = sSodespRaw.toUpperCase();
      var sSodespOrderDesc = (sSodespRaw && sSodespUpper !== "CND" && sSodespUpper !== "CNC" && sSodespUpper !== "CNP") ? sSodespRaw : "";
      var mOrderTypeNames = {
        "ZOR": this.getText("orderTypeZORName"),
        "ZDL": this.getText("orderTypeZDLName"),
        "ZSP": this.getText("orderTypeZSPName")
      };
      var sDescFromSet = (this._mOrderTypeDescMap && this._mOrderTypeDescMap[sOrderType]) || "";
      var sOrderTypeName = sDescFromSet || sSodespOrderDesc || oLocal.orderTypeName || mOrderTypeNames[sOrderType] || "";
      var sOrderTypeDisplay = sOrderType
        ? ((sOrderTypeName && sOrderTypeName !== sOrderType) ? (sOrderType + " - " + sOrderTypeName) : sOrderType)
        : sOrderTypeName;

      var sRawStatus = String(oRaw.Status || oLocal.status || this.getText("orderStatusCreated")).trim();
      var sStatus = sRawStatus;
      var sStatusState = oLocal.statusState || "Success";
      if (sRawStatus === "C") {
        sStatus = this.getText("orderStatusCreated");
        sStatusState = "Success";
      } else if (sRawStatus === "B") {
        sStatus = this.getText("orderStatusInProcess");
        sStatusState = "Information";
      } else if (sRawStatus === "F") {
        sStatus = this.getText("orderStatusFulfilled");
        sStatusState = "None";
      } else if (sRawStatus === "A") {
        sStatus = this.getText("orderStatusOpen");
        sStatusState = "Warning";
      }

      var oVsbedInfo = this._extractVsbedInfo(oRaw, oLocal);
      var sDeliveryMethod = oVsbedInfo.key;
      var sDeliveryMethodDesc = oVsbedInfo.desc;
      var sDeliveryMethodDisplay = oVsbedInfo.display;

      var fTotal = parseFloat(oRaw.GrandTotal || oRaw.TotalAmount);
      if (isNaN(fTotal)) {
        fTotal = Number(oLocal.totalAmount || 0);
      }
      var fVat = parseFloat(oRaw.Tax);
      if (isNaN(fVat)) {
        fVat = Number((oLocal.pricing && oLocal.pricing.vat) || 0);
      }
      var fFreight = parseFloat(oRaw.Freight);
      if (isNaN(fFreight)) {
        fFreight = Number((oLocal.pricing && oLocal.pricing.deliveryFee) || 0);
      }
      var fNetValue = (oLocal.pricing && typeof oLocal.pricing.netValue === "number")
        ? oLocal.pricing.netValue
        : Math.max(0, +(fTotal - fVat - fFreight).toFixed(2));

      var aRawItems = (oRaw.OrderItemSet && Array.isArray(oRaw.OrderItemSet.results))
        ? oRaw.OrderItemSet.results
        : (Array.isArray(oRaw.OrderItemSet) ? oRaw.OrderItemSet : null);
      var aMappedItems = oLocal.items || [];
      if (aRawItems && aRawItems.length > 0 && aMappedItems.length === 0) {
        var that = this;
        aMappedItems = aRawItems.map(function (it, idx) {
          var sItemNo = String(it.ItemNumber || ((idx + 1) * 10));
          return {
            item: String(parseInt(sItemNo, 10)),
            rawItemNumber: sItemNo,
            articleId: it.Product || it.MaterialNumber || "",
            name: it.ProductName || it.Product || "",
            description: it.ProductName || it.Product || "",
            category: that.getText("generalMerchandiseCategory"),
            qty: parseFloat(it.Quantity || 1) || 1,
            netPrice: parseFloat(it.FinalPrice || 0) || 0,
            netValue: parseFloat(it.NetAmount || 0) || 0,
            um: it.UnitofMeasure || it.UnitofMeasureTxt || that.getText("eaUnit"),
            site: String(it.Site || it.site || it.Plant || "").trim(),
            itemCat: String(it.Pstyv || it.pstyv || it.PSTYV || it.ItemCategory || it.ItemCat || "").trim(),
            salesPersonId: String(it.Salesper || it.salesper || it.SalesPersonId || it.SalesPersonID || "").trim(),
            extendedGuarantee: String(it.Extgaurpr || it.extgaurpr || it.ExtendedGuarantee || "").trim(),
            rejReason: String(it.Abgru || it.abgru || it.ABGRU || it.RejectionReason || "").trim(),
            rejReasonText: String(it.Bezei || it.bezei || it.BEZEI || it.RejectionReasonText || "").trim()
          };
        });
      }

      var sCustomerBp = String(oRaw.CustomerID || oRaw.Payee || oRaw.ShipToPartnerID || oLocal.customerBp || "").trim();
      var sCustomerName = String(oRaw.CustomerName || oRaw.ShipToPartnerName || oRaw.ShipToContact || oLocal.customerName || "").trim();
      var sAddrParts = [
        oRaw.ShipToAddressLine1,
        oRaw.ShipToAddressLine2,
        oRaw.ShipToCity,
        oRaw.ShipToRegion,
        oRaw.ShipToPostalCode
      ].filter(Boolean).join(", ");

      return Object.assign({}, oLocal, {
        salesOrderNo: sSoNo,
        orderDate: this._formatODataDate(oRaw.OrderDate) || oLocal.orderDate || "",
        requestedDeliveryDate: this._formatODataDate(oRaw.RequestedDate) || oLocal.requestedDeliveryDate || "",
        status: sStatus,
        statusState: sStatusState,
        customerName: sCustomerName,
        customerBp: sCustomerBp,
        country: String(oRaw.ShipToCountry || oLocal.country || "ZA").trim(),
        soldToParty: oLocal.soldToParty || (sCustomerBp ? (sCustomerBp + " - " + sCustomerName) : sCustomerName),
        shipToParty: oLocal.shipToParty || (sCustomerBp ? (sCustomerBp + " - " + sCustomerName) : sCustomerName),
        orderType: sOrderType,
        orderTypeName: sOrderTypeName,
        orderTypeDesc: sOrderTypeDisplay,
        orderTypeDisplay: sOrderTypeDisplay,
        tvLicenseType: (function () {
          var sCode = String(
            oRaw.Tvlicensetype || oRaw.TvLicenseType || oRaw.tvlicensetype || oRaw.tvLicenseType || oRaw.TvLicType ||
            oLocal.tvLicenseCode || oLocal.tvLicenseType || ""
          ).trim();
          if (!oRaw.Tvlicensetype && !oRaw.TvLicenseType && !oRaw.tvlicensetype && !oRaw.tvLicenseType && !oRaw.TvLicType && sCode.indexOf(" - ") !== -1) {
            sCode = sCode.split(" - ")[0].trim();
          }
          if (!sCode && aRawItems && aRawItems.length > 0) {
            for (var i = 0; i < aRawItems.length; i++) {
              var sItCode = String((aRawItems[i] && (aRawItems[i].Tvlicensetype || aRawItems[i].TvLicenseType || aRawItems[i].tvlicensetype)) || "").trim();
              if (sItCode) {
                sCode = sItCode;
                break;
              }
            }
          }
          return sCode === "00" ? "" : sCode;
        })(),
        tvLicenseDesc: (function () {
          var sCode = String(
            oRaw.Tvlicensetype || oRaw.TvLicenseType || oRaw.tvlicensetype || oRaw.tvLicenseType || oRaw.TvLicType ||
            oLocal.tvLicenseCode || oLocal.tvLicenseType || ""
          ).trim();
          if (sCode.indexOf(" - ") !== -1) {
            sCode = sCode.split(" - ")[0].trim();
          }
          var sItemDesc = "";
          if (aRawItems && aRawItems.length > 0) {
            for (var i = 0; i < aRawItems.length; i++) {
              var it = aRawItems[i] || {};
              if (!sCode) {
                sCode = String(it.Tvlicensetype || it.TvLicenseType || it.tvlicensetype || "").trim();
              }
              sItemDesc = String(it.Tvlicensedescr || it.Tvlicensedesc || it.TvLicenseDesc || "").trim();
              if (sItemDesc) {
                break;
              }
            }
          }
          if (sCode === "00") {
            return "";
          }
          var sDescFromSet = (this._mTvLicenseDescMap && (this._mTvLicenseDescMap[sCode] || this._mTvLicenseDescMap[sCode.toUpperCase()])) || "";
          return String(
            oRaw.Tvlicensedesc || oRaw.Tvlicensedescr || oRaw.TvLicenseDesc || oRaw.tvlicensedesc || oRaw.tvlicensedescr || oRaw.tvLicenseDesc ||
            sItemDesc || sDescFromSet || oLocal.tvLicenseDesc || ""
          ).trim();
        }).call(this),
        tvLicenseDisplay: (function () {
          var sCode = String(
            oRaw.Tvlicensetype || oRaw.TvLicenseType || oRaw.tvlicensetype || oRaw.tvLicenseType || oRaw.TvLicType ||
            oLocal.tvLicenseCode || oLocal.tvLicenseType || ""
          ).trim();
          if (!oRaw.Tvlicensetype && !oRaw.TvLicenseType && !oRaw.tvlicensetype && !oRaw.tvLicenseType && !oRaw.TvLicType && sCode.indexOf(" - ") !== -1) {
            sCode = sCode.split(" - ")[0].trim();
          }
          var sItemDesc = "";
          if (aRawItems && aRawItems.length > 0) {
            for (var i = 0; i < aRawItems.length; i++) {
              var it = aRawItems[i] || {};
              if (!sCode) {
                sCode = String(it.Tvlicensetype || it.TvLicenseType || it.tvlicensetype || "").trim();
              }
              sItemDesc = String(it.Tvlicensedescr || it.Tvlicensedesc || it.TvLicenseDesc || "").trim();
              if (sItemDesc) {
                break;
              }
            }
          }
          if (sCode === "00") {
            return "";
          }
          var sDescFromSet = (this._mTvLicenseDescMap && (this._mTvLicenseDescMap[sCode] || this._mTvLicenseDescMap[sCode.toUpperCase()])) || "";
          var sDesc = String(
            oRaw.Tvlicensedesc || oRaw.Tvlicensedescr || oRaw.TvLicenseDesc || oRaw.tvlicensedesc || oRaw.tvlicensedescr || oRaw.tvLicenseDesc ||
            sItemDesc || sDescFromSet || oLocal.tvLicenseDesc || ""
          ).trim();
          if (sCode) {
            if (!sDesc || sDesc.toUpperCase() === sCode.toUpperCase()) {
              return sCode;
            }
            return sDesc.indexOf(sCode + " - ") === 0 ? sDesc : (sCode + " - " + sDesc);
          }
          return sDesc;
        }).call(this),
        poNumber: String(oRaw.PO || oLocal.poNumber || "").trim(),
        salesOrg: oLocal.salesOrg || (oRaw.SalesOrganization ? (oRaw.SalesOrganization + " - " + this.getText("salesOrgSouthAfricaSuffix")) : ("1000 - " + this.getText("salesOrgSouthAfricaSuffix"))),
        paymentTerms: oLocal.paymentTerms || oRaw.PaymentTerms || this.getText("paymentTermsValue"),
        deliveryMethod: sDeliveryMethod,
        deliveryMethodDesc: sDeliveryMethodDesc,
        deliveryMethodDisplay: sDeliveryMethodDisplay,
        deliveryMethodTitle: sDeliveryMethodDisplay,
        deliveryType: sDeliveryMethod,
        deliveryAddress: oLocal.deliveryAddress || sAddrParts,
        carrier: oRaw.ShippingCarrier || oLocal.carrier || "",
        incoterms: oRaw.ShippingIncoTerms || oLocal.incoterms || "",
        shippingInstructions: oRaw.ShipmentInstruction || oLocal.shippingInstructions || "",
        notesToReceiver: oRaw.NotesToReceiver || oLocal.notesToReceiver || "",
        deliveryBlock: String(oRaw.Lifsk || oRaw.lifsk || oRaw.LIFSK || oRaw.DeliveryBlock || "").trim(),
        deliveryBlockText: String(oRaw.Vtext || oRaw.vtext || oRaw.VTEXT || oRaw.DeliveryBlockText || "").trim(),
        deliveryBlockDisplay: (function () {
          var sCode = String(oRaw.Lifsk || oRaw.lifsk || oRaw.LIFSK || oRaw.DeliveryBlock || "").trim();
          var sDesc = String(oRaw.Vtext || oRaw.vtext || oRaw.VTEXT || oRaw.DeliveryBlockText || "").trim();
          if (sCode && sDesc) {
            if (sDesc.indexOf(sCode + " - ") === 0) {
              return sDesc;
            }
            return sCode === sDesc ? sCode : (sCode + " - " + sDesc);
          }
          return sCode || sDesc || this.getText("deliveryBlockNotBlocked");
        }).call(this),
        currency: oRaw.Currency || oLocal.currency || "ZAR",
        pricing: {
          netValue: fNetValue,
          discounts: Number((oLocal.pricing && oLocal.pricing.discounts) || 0),
          vat: fVat,
          deliveryFee: fFreight,
          total: fTotal
        },
        financial: {
          totalPriceInclTax: fTotal,
          requestedDownpayment: (oRaw.Reqdp !== undefined && String(oRaw.Reqdp).trim() !== "")
            ? parseFloat(String(oRaw.Reqdp).trim())
            : ((oLocal.financial && oLocal.financial.requestedDownpayment !== undefined) ? oLocal.financial.requestedDownpayment : ""),
          receivedDownpayment: (oRaw.Rcvddp !== undefined && String(oRaw.Rcvddp).trim() !== "")
            ? parseFloat(String(oRaw.Rcvddp).trim())
            : ((oLocal.financial && oLocal.financial.receivedDownpayment !== undefined) ? oLocal.financial.receivedDownpayment : "")
        },
        totalAmount: fTotal,
        items: aMappedItems
      });
    },

    _loadOrderTypeDescriptions: function () {
      if (this._oOrderTypeDescPromise) {
        return this._oOrderTypeDescPromise;
      }
      var oSalesOrderManageModel = this._getSalesOrderManageODataModel();
      var that = this;
      this._oOrderTypeDescPromise = new Promise(function (resolve) {
        oSalesOrderManageModel.read("/SalesordertypeSet", {
          success: function (oData) {
            var mMap = {};
            var aResults = (oData && oData.results) ? oData.results : (Array.isArray(oData) ? oData : []);
            aResults.forEach(function (item) {
              var sKey = String((item && (item.salesordertype || item.Salesordertype || item.SalesOrdType)) || "").trim();
              var sDesc = String((item && (item.sodesp || item.Sodesp || item.SODESP)) || "").trim();
              if (sKey && sDesc) {
                mMap[sKey] = sDesc;
              }
            });
            that._mOrderTypeDescMap = mMap;
            resolve(mMap);
          },
          error: function () {
            that._mOrderTypeDescMap = that._mOrderTypeDescMap || {};
            resolve(that._mOrderTypeDescMap);
          }
        });
      });
      return this._oOrderTypeDescPromise;
    },

    _loadTvLicenseDescriptions: function () {
      if (this._oTvLicenseDescPromise) {
        return this._oTvLicenseDescPromise;
      }
      var oSalesOrderManageModel = this._getSalesOrderManageODataModel();
      var that = this;
      this._oTvLicenseDescPromise = new Promise(function (resolve) {
        oSalesOrderManageModel.read("/TvLicenseSet", {
          success: function (oData) {
            var mMap = {};
            var aResults = (oData && oData.results) ? oData.results : (Array.isArray(oData) ? oData : []);
            aResults.forEach(function (item) {
              var sKey = String((item && (item.tvLicenseType || item.Tvlicensetype || item.TvLicenseType || item.tvlicensetype)) || "").trim();
              var sDesc = String((item && (item.description || item.Description || item.Tvlicensedesc || item.Tvlicensedescr || item.tvlicensedesc || item.tvlicensedescr)) || "").trim();
              if (sKey && sKey !== "00" && sDesc) {
                mMap[sKey] = sDesc;
                mMap[sKey.toUpperCase()] = sDesc;
              }
            });
            that._mTvLicenseDescMap = mMap;
            resolve(mMap);
          },
          error: function () {
            that._mTvLicenseDescMap = that._mTvLicenseDescMap || {};
            resolve(that._mTvLicenseDescMap);
          }
        });
      });
      return this._oTvLicenseDescPromise;
    },

    _extractVsbedInfo: function (oRaw, oLocal) {
      var bHasVsbedProp = !!(oRaw && (oRaw.Vsbed !== undefined || oRaw.VSBED !== undefined || oRaw.vsbed !== undefined));
      var sKey = bHasVsbedProp
        ? String(oRaw.Vsbed !== undefined ? oRaw.Vsbed : (oRaw.VSBED !== undefined ? oRaw.VSBED : oRaw.vsbed) || "").trim()
        : String((oLocal && oLocal.deliveryMethod) || "").trim();

      if (!sKey) {
        return { key: "", desc: "", display: "" };
      }

      var mDefaultVsbedDesc = {
        "01": this.getText("deliveryMethodCND"),
        "02": this.getText("vsbedCNCDisplay"),
        "03": this.getText("deliveryMethodCNP")
      };
      var sDesc = mDefaultVsbedDesc[sKey] || "";
      var aDescCandidates = [
        "VtextVsbed",
        "Vsbeddesc", "VsbedDesc", "vsbeddesc", "vsbedDesc", "VSBEDDESC", "Vsbed_desc",
        "Vsbeddescr", "VsbedDescr", "vsbeddescr", "VSBEDDESCR",
        "Vsbedtext", "VsbedText", "vsbedtext", "vsbedText", "VSBEDTEXT", "Vsbed_text",
        "Vsbedtxt", "VsbedTxt", "vsbedtxt", "Vsbed_txt", "VsbedName", "vsbedName",
        "ShippingConditionText", "ShippingConditionDesc", "ShippingCondDesc", "ShippingCondText",
        "DeliveryMethodDesc", "DeliveryMethodText", "DelivMethodDesc", "DeliveryDesc", "DelDesc"
      ];
      if (!sDesc) {
        for (var i = 0; i < aDescCandidates.length; i++) {
          var vVal = oRaw && oRaw[aDescCandidates[i]];
          if (vVal !== undefined && vVal !== null && String(vVal).trim() !== "") {
            sDesc = String(vVal).trim();
            break;
          }
        }
      }
      if (!sDesc && oRaw) {
        var aRawKeys = Object.keys(oRaw);
        for (var j = 0; j < aRawKeys.length; j++) {
          var sProp = aRawKeys[j];
          var sLower = sProp.toLowerCase();
          if (sLower !== "vsbed" && sLower.indexOf("vsbed") !== -1) {
            var vDyn = oRaw[sProp];
            if (vDyn !== undefined && vDyn !== null && String(vDyn).trim() !== "") {
              sDesc = String(vDyn).trim();
              break;
            }
          }
        }
      }
      if (!sDesc && this._mVsbedDescMap) {
        sDesc = this._mVsbedDescMap[sKey] || this._mVsbedDescMap[sKey.toUpperCase()] || "";
      }
      if (!sDesc && !bHasVsbedProp && oLocal && oLocal.deliveryMethodDesc) {
        sDesc = String(oLocal.deliveryMethodDesc).trim();
      }

      var sDisplay = sKey;
      if (sDesc && sDesc.toUpperCase() !== sKey.toUpperCase()) {
        sDisplay = sDesc.indexOf(sKey + " - ") === 0 ? sDesc : (sKey + " - " + sDesc);
      }
      return {
        key: sKey,
        desc: sDesc,
        display: sDisplay
      };
    },

    _loadVsbedDescriptions: function () {
      if (this._oVsbedDescPromise) {
        return this._oVsbedDescPromise;
      }
      var oSalesOrderManageModel = this._getSalesOrderManageODataModel();
      var that = this;
      this._oVsbedDescPromise = new Promise(function (resolve) {
        var fnInspectAndLoad = function () {
          var oMeta = oSalesOrderManageModel && oSalesOrderManageModel.getServiceMetadata && oSalesOrderManageModel.getServiceMetadata();
          var aSchemas = (oMeta && oMeta.dataServices && Array.isArray(oMeta.dataServices.schema)) ? oMeta.dataServices.schema : [];
          var sEntitySetName = "";
          aSchemas.forEach(function (oSchema) {
            var aContainers = Array.isArray(oSchema.entityContainer) ? oSchema.entityContainer : [];
            aContainers.forEach(function (oContainer) {
              var aSets = Array.isArray(oContainer.entitySet) ? oContainer.entitySet : [];
              aSets.forEach(function (oSet) {
                var sName = String((oSet && oSet.name) || "");
                if (!sEntitySetName && /vsbed|tvsb|shippingcond|deliverymethod/i.test(sName)) {
                  sEntitySetName = sName;
                }
              });
            });
          });
          if (!sEntitySetName) {
            that._mVsbedDescMap = that._mVsbedDescMap || {};
            resolve(that._mVsbedDescMap);
            return;
          }
          oSalesOrderManageModel.read("/" + sEntitySetName, {
            success: function (oData) {
              var mMap = {};
              var aResults = (oData && oData.results) ? oData.results : (Array.isArray(oData) ? oData : []);
              aResults.forEach(function (item) {
                if (!item || typeof item !== "object") {
                  return;
                }
                var sKey = String(item.Vsbed || item.vsbed || item.VSBED || item.key || item.Key || "").trim();
                var sDesc = String(item.Vtext || item.vtext || item.VTEXT || item.description || item.Description || item.text || item.Text || item.Bezei || item.bezei || item.desc || item.Desc || "").trim();
                if (!sKey || !sDesc) {
                  Object.keys(item).forEach(function (k) {
                    if (k === "__metadata") {
                      return;
                    }
                    var kl = k.toLowerCase();
                    var val = String(item[k] || "").trim();
                    if (!val) {
                      return;
                    }
                    if (!sKey && (kl.indexOf("vsbed") !== -1 || kl === "code" || kl === "id")) {
                      sKey = val;
                    } else if (!sDesc && (kl.indexOf("vtext") !== -1 || kl.indexOf("desc") !== -1 || kl.indexOf("text") !== -1 || kl.indexOf("name") !== -1)) {
                      sDesc = val;
                    }
                  });
                }
                if (sKey && sDesc) {
                  mMap[sKey] = sDesc;
                  mMap[sKey.toUpperCase()] = sDesc;
                }
              });
              that._mVsbedDescMap = mMap;
              resolve(mMap);
            },
            error: function () {
              that._mVsbedDescMap = that._mVsbedDescMap || {};
              resolve(that._mVsbedDescMap);
            }
          });
        };

        if (oSalesOrderManageModel && typeof oSalesOrderManageModel.metadataLoaded === "function") {
          oSalesOrderManageModel.metadataLoaded().then(fnInspectAndLoad, function () {
            that._mVsbedDescMap = that._mVsbedDescMap || {};
            resolve(that._mVsbedDescMap);
          });
        } else {
          fnInspectAndLoad();
        }
      });
      return this._oVsbedDescPromise;
    },

    _reloadOrders: function (sSalesOrderNumber) {
      var oSalesOrdersModel = this.getOwnerComponent().getModel("salesOrders");
      if (!oSalesOrdersModel) {
        return;
      }

      var sTrimmedOrderNo = String(sSalesOrderNumber || "").trim();
      this._sActiveBackendOrderFilter = sTrimmedOrderNo;

      var mLocalByNo = this._mLocalOrdersByNo || {};
      var aExisting = oSalesOrdersModel.getProperty("/orders") || [];
      aExisting.forEach(function (ord) {
        if (ord && ord.salesOrderNo) {
          mLocalByNo[String(ord.salesOrderNo)] = ord;
        }
      });
      this._mLocalOrdersByNo = mLocalByNo;

      var oTable = this.byId("salesOrdersTable");
      if (oTable) {
        oTable.setBusyIndicatorDelay(0);
        oTable.setBusy(true);
      }

      var oSalesOrderManageModel = this._getSalesOrderManageODataModel();
      var pOrderTypes = this._loadOrderTypeDescriptions();
      var pTvLicenses = this._loadTvLicenseDescriptions();
      var pVsbeds = this._loadVsbedDescriptions();
      var that = this;

      var oReadOptions = {
        success: function (oData) {
          var aRawOrders = (oData && oData.results) ? oData.results : (Array.isArray(oData) ? oData : []);
          Promise.all([pOrderTypes, pTvLicenses, pVsbeds]).then(function () {
            if (oTable) {
              oTable.setBusy(false);
            }
            var aMappedOrders = aRawOrders.map(function (oRaw) {
              var oMapped = that._mapODataSalesOrder(oRaw, mLocalByNo);
              if (oMapped && oMapped.salesOrderNo) {
                mLocalByNo[String(oMapped.salesOrderNo)] = oMapped;
              }
              return oMapped;
            });

            oSalesOrdersModel.setProperty("/orders", aMappedOrders);
            that._updateFilterOptionsFromOrders(aMappedOrders);
            that.onApplyFilters();
          });
        },
        error: function (oError) {
          if (oTable) {
            oTable.setBusy(false);
          }
          oSalesOrdersModel.setProperty("/orders", []);
          that._updateFilterOptionsFromOrders([]);
          that.onApplyFilters();
          that._showBackendError(oError, that.getText("salesOrdersLoadErrorTitle"));
        }
      };

      if (sTrimmedOrderNo) {
        oReadOptions.filters = [new Filter("SalesOrderNumber", FilterOperator.EQ, sTrimmedOrderNo)];
      }

      oSalesOrderManageModel.read("/SalesOrders", oReadOptions);
    },

    _updateFilterOptionsFromOrders: function (aOrders) {
      var oSalesOrdersModel = this.getOwnerComponent().getModel("salesOrders");
      if (!oSalesOrdersModel) {
        return;
      }

      var aOrderTypes = [];
      var aTvLicenseTypes = [];
      var aDeliveryMethods = [];

      var mSeenOrderTypes = {};
      var mSeenTvLicenses = {};
      var mSeenDeliveryMethods = {};

      (aOrders || []).forEach(function (oOrder) {
        if (!oOrder) {
          return;
        }

        var sOrderType = String(oOrder.orderType || "").trim();
        if (sOrderType && !mSeenOrderTypes[sOrderType]) {
          mSeenOrderTypes[sOrderType] = true;
          var sOrderTypeName = String(oOrder.orderTypeName || "").trim();
          aOrderTypes.push({
            key: sOrderType,
            text: (sOrderTypeName && sOrderTypeName !== sOrderType) ? (sOrderType + " - " + sOrderTypeName) : sOrderType
          });
        }

        var sTvLic = String(oOrder.tvLicenseType || "").trim();
        if (sTvLic && sTvLic !== "00" && !mSeenTvLicenses[sTvLic]) {
          mSeenTvLicenses[sTvLic] = true;
          var sTvLicDisplay = String(oOrder.tvLicenseDisplay || "").trim();
          aTvLicenseTypes.push({
            key: sTvLic,
            text: sTvLicDisplay || sTvLic
          });
        }

        var sDelMethod = String(oOrder.deliveryMethod || "").trim();
        if (sDelMethod && !mSeenDeliveryMethods[sDelMethod]) {
          mSeenDeliveryMethods[sDelMethod] = true;
          var sDelDisplay = String(oOrder.deliveryMethodDisplay || oOrder.deliveryMethodTitle || "").trim();
          aDeliveryMethods.push({
            key: sDelMethod,
            text: sDelDisplay || sDelMethod
          });
        }
      });

      oSalesOrdersModel.setProperty("/filterOptions", {
        orderTypes: aOrderTypes,
        tvLicenseTypes: aTvLicenseTypes,
        deliveryMethods: aDeliveryMethods
      });

      var fnFilterValidKeys = function (vKeys, mAllowed) {
        var aKeys = Array.isArray(vKeys) ? vKeys : (vKeys ? [vKeys] : []);
        return aKeys
          .map(function (sKey) { return String(sKey || "").trim(); })
          .filter(function (sKey) { return !!sKey && !!mAllowed[sKey]; });
      };

      var aCurrOrderTypes = fnFilterValidKeys(oSalesOrdersModel.getProperty("/filters/orderTypes"), mSeenOrderTypes);
      oSalesOrdersModel.setProperty("/filters/orderTypes", aCurrOrderTypes);
      var oOrderTypeCombo = this.byId("filterOrderTypeSelect");
      if (oOrderTypeCombo && typeof oOrderTypeCombo.setSelectedKeys === "function") {
        oOrderTypeCombo.setSelectedKeys(aCurrOrderTypes);
      }

      var aCurrTvLics = fnFilterValidKeys(oSalesOrdersModel.getProperty("/filters/tvLicenseTypes"), mSeenTvLicenses);
      oSalesOrdersModel.setProperty("/filters/tvLicenseTypes", aCurrTvLics);
      var oTvLicCombo = this.byId("filterTvLicenseSelect");
      if (oTvLicCombo && typeof oTvLicCombo.setSelectedKeys === "function") {
        oTvLicCombo.setSelectedKeys(aCurrTvLics);
      }

      var aCurrDelMethods = fnFilterValidKeys(oSalesOrdersModel.getProperty("/filters/deliveryMethods"), mSeenDeliveryMethods);
      oSalesOrdersModel.setProperty("/filters/deliveryMethods", aCurrDelMethods);
      var oDelMethodCombo = this.byId("filterDeliveryMethodSelect");
      if (oDelMethodCombo && typeof oDelMethodCombo.setSelectedKeys === "function") {
        oDelMethodCombo.setSelectedKeys(aCurrDelMethods);
      }
    },

    onRefreshPress: function () {
      var oSalesOrdersModel = this.getOwnerComponent().getModel("salesOrders");
      var sSearchQuery = oSalesOrdersModel ? String(oSalesOrdersModel.getProperty("/filters/searchQuery") || "").trim() : "";
      var sActiveFilter = (this._sActiveBackendOrderFilter && this._sActiveBackendOrderFilter === sSearchQuery) ? sSearchQuery : "";
      this._reloadOrders(sActiveFilter);
      MessageToast.show(this.getText("salesOrdersRefreshedToast"));
    },

    onGoSearchPress: function () {
      var oModel = this.getOwnerComponent().getModel("salesOrders");
      if (!oModel) {
        return;
      }
      var sOrderNoSearch = String(oModel.getProperty("/filters/searchQuery") || "").trim();
      if (sOrderNoSearch) {
        this._reloadOrders(sOrderNoSearch);
      } else if (this._sActiveBackendOrderFilter) {
        this._reloadOrders("");
      } else {
        this.onApplyFilters();
      }
    },

    onCreateSalesOrderPress: function () {
      this.getRouter().navTo("customerWizard");
    },

    onApplyFilters: function () {
      var oModel = this.getOwnerComponent().getModel("salesOrders");
      if (!oModel) return;

      var aOrders = oModel.getProperty("/orders") || [];
      var oFilters = oModel.getProperty("/filters") || {};

      var sRawSearch = String(oFilters.searchQuery || "").trim();
      var sSearch = sRawSearch.toLowerCase();
      var bMatchesActiveBackendFilter = !!this._sActiveBackendOrderFilter && this._sActiveBackendOrderFilter === sRawSearch;
      var sSearchStripped = sSearch.replace(/^0+/, "");
      var fnGetSelectedKeys = function (sControlId, vModelKeys) {
        var oCtrl = this.byId(sControlId);
        var aRawKeys = (oCtrl && typeof oCtrl.getSelectedKeys === "function")
          ? oCtrl.getSelectedKeys()
          : (Array.isArray(vModelKeys) ? vModelKeys : (vModelKeys ? [vModelKeys] : []));
        return (aRawKeys || [])
          .map(function (sKey) { return String(sKey || "").trim(); })
          .filter(Boolean);
      }.bind(this);

      var aOrderTypes = fnGetSelectedKeys("filterOrderTypeSelect", oFilters.orderTypes);
      var aTvLicenses = fnGetSelectedKeys("filterTvLicenseSelect", oFilters.tvLicenseTypes);
      var aDeliveryMethods = fnGetSelectedKeys("filterDeliveryMethodSelect", oFilters.deliveryMethods);
      var sStatus = String(oFilters.status || "").trim();

      oModel.setProperty("/filters/orderTypes", aOrderTypes);
      oModel.setProperty("/filters/tvLicenseTypes", aTvLicenses);
      oModel.setProperty("/filters/deliveryMethods", aDeliveryMethods);

      var aFiltered = aOrders.filter(function (order) {
        if (sSearch && !bMatchesActiveBackendFilter) {
          var sNo = String(order.salesOrderNo || "").toLowerCase();
          var sNoStripped = sNo.replace(/^0+/, "");
          var sCust = String(order.customerName || "").toLowerCase();
          var sBp = String(order.customerBp || "").toLowerCase();
          var sPo = String(order.poNumber || "").toLowerCase();
          if (sNo.indexOf(sSearch) === -1 &&
              (!sSearchStripped || sNoStripped !== sSearchStripped) &&
              sCust.indexOf(sSearch) === -1 &&
              sBp.indexOf(sSearch) === -1 &&
              sPo.indexOf(sSearch) === -1) {
            return false;
          }
        }

        if (aOrderTypes.length > 0 && aOrderTypes.indexOf(String(order.orderType || "").trim()) === -1) {
          return false;
        }

        if (aTvLicenses.length > 0 && aTvLicenses.indexOf(String(order.tvLicenseType || "").trim()) === -1) {
          return false;
        }

        if (aDeliveryMethods.length > 0 && aDeliveryMethods.indexOf(String(order.deliveryMethod || "").trim()) === -1) {
          return false;
        }

        if (sStatus && String(order.status || "").trim() !== sStatus) {
          return false;
        }

        return true;
      });

      oModel.setProperty("/filteredOrders", aFiltered);
    },

    onClearFilters: function () {
      var oModel = this.getOwnerComponent().getModel("salesOrders");
      var bHadBackendFilter = !!this._sActiveBackendOrderFilter;
      if (oModel) {
        oModel.setProperty("/filters", {
          searchQuery: "",
          orderTypes: [],
          tvLicenseTypes: [],
          deliveryMethods: [],
          status: ""
        });
      }
      ["filterOrderTypeSelect", "filterTvLicenseSelect", "filterDeliveryMethodSelect"].forEach(function (sId) {
        var oCtrl = this.byId(sId);
        if (oCtrl && typeof oCtrl.setSelectedKeys === "function") {
          oCtrl.setSelectedKeys([]);
        }
      }, this);
      if (oModel) {
        if (bHadBackendFilter) {
          this._reloadOrders("");
        } else {
          var aOrders = oModel.getProperty("/orders") || [];
          oModel.setProperty("/filteredOrders", aOrders);
        }
      }
      MessageToast.show(this.getText("filtersClearedToast"));
    },

    onOrderRowPress: function (oEvent) {
      var oSource = oEvent.getSource();
      var oContext = oSource.getBindingContext("salesOrders");
      if (!oContext) return;

      var oOrder = oContext.getObject();
      if (oOrder && oOrder.salesOrderNo) {
        var oSalesOrdersModel = this.getOwnerComponent().getModel("salesOrders");
        if (oSalesOrdersModel) {
          oSalesOrdersModel.setProperty("/selectedOrderItem", oOrder);
        }
        this.getRouter().navTo("salesOrderDetail", {
          orderId: oOrder.salesOrderNo
        });
      }
    }
  });
});
