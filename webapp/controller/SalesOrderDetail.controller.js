sap.ui.define([
  "sap/ui/salesorder/store/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/ui/salesorder/store/model/formatter",
  "sap/m/MessageToast",
  "sap/m/MessageBox",
  "sap/ui/core/routing/History",
  "sap/ui/model/Filter",
  "sap/ui/model/FilterOperator",
  "sap/ui/core/Fragment",
  "sap/ui/salesorder/store/model/models",
  "sap/m/VBox",
  "sap/m/HBox",
  "sap/m/Text",
  "sap/m/Image",
  "sap/ui/core/Icon",
  "sap/ui/core/CustomData"
], function (BaseController, JSONModel, formatter, MessageToast, MessageBox, History, Filter, FilterOperator, Fragment, models, VBox, HBox, Text, Image, Icon, CustomData) {
  "use strict";

  return BaseController.extend("sap.ui.salesorder.store.controller.SalesOrderDetail", {
    formatter: formatter,

    onInit: function () {
      var oUiModel = new JSONModel({
        isEditMode: false,
        isPosBlank: true,
        isZeroRequestedDownpayment: false
      });
      this.getView().setModel(oUiModel, "ui");

      var oSelectedOrderModel = new JSONModel(this._createEmptyOrderModel(""));
      this.getView().setModel(oSelectedOrderModel, "selectedOrder");

      var oPreviewModel = new JSONModel({
        title: "",
        isPdf: false,
        isImage: false,
        src: "",
        pdfHtml: "",
        attachment: null
      });
      this.getView().setModel(oPreviewModel, "preview");

      var oFilterModel = new JSONModel({
        search: "",
        userId: "259703",
        site: "",
        promoMember: ""
      });
      this.getView().setModel(oFilterModel, "filterModel");

      var oArtListModel = new JSONModel({
        results: []
      });
      this.getView().setModel(oArtListModel, "artList");

      var oRouter = this.getRouter();
      if (oRouter) {
        oRouter.getRoute("salesOrderDetail").attachPatternMatched(this._onRouteMatched, this);
      }

      this._loadSalesPersonSet();
      this._loadOrgStructDescriptions();
      this._loadDropdownsIfNeeded();
      this._loadDeliveryMethodSet();
      this._loadBopisSet();
      this._attachDeliveryCardEvents();
      var that = this;
      var oItemsTable = this.byId("orderDetailItemsTable");
      if (oItemsTable && !this._bSalesPersonDelegateAttached) {
        this._bSalesPersonDelegateAttached = true;
        oItemsTable.addEventDelegate({
          onfocusout: function (oEvt) {
            var oDomTarget = oEvt && oEvt.target;
            var oInputEl = oDomTarget && oDomTarget.closest ? oDomTarget.closest(".sapMInputBase") : null;
            if (!oInputEl) {
              return;
            }
            var oInputCtrl = sap.ui.getCore().byId(oInputEl.id);
            if (!oInputCtrl || typeof oInputCtrl.getBindingPath !== "function") {
              return;
            }
            if (oInputCtrl.getBindingPath("value") === "salesPersonId") {
              that._validateSalesPersonInputControl(oInputCtrl, oInputCtrl.getValue(), true);
            }
          }
        });
      }
    },

    _createEmptyOrderModel: function (sOrderId) {
      return {
        salesOrderNo: sOrderId || "",
        orderDate: "",
        requestedDeliveryDate: "",
        status: "",
        statusState: "None",
        customerName: "",
        customerBp: "",
        customerIdNumber: "",
        customerMobile: "",
        customerEmail: "",
        soldToParty: "",
        shipToParty: "",
        orderType: "",
        orderTypeName: "",
        orderTypeDesc: "",
        tvLicenseType: "",
        poNumber: "",
        salesOrg: "",
        paymentTerms: "",
        deliveryMethod: "",
        deliveryMethodKey: "CND",
        deliveryMethodTitle: "",
        deliveryType: "",
        deliveryAddress: "",
        delivery: this._createDeliveryState("01", null, ""),
        supplyingSite: "",
        shippingPoint: "",
        carrier: "",
        incoterms: "",
        shippingInstructions: "",
        notesToReceiver: "",
        shipmentPriority: "",
        shipmentPriorityText: "",
        posTransaction: "",
        deliveryBlock: "",
        deliveryBlockText: "",
        deliveryBlockDisplay: this.getText("deliveryBlockNotBlocked"),
        currency: "",
        pricing: {
          netValue: 0,
          discounts: 0,
          vat: 0,
          deliveryFee: 0,
          total: 0
        },
        financial: {
          totalPriceInclTax: 0,
          requestedDownpayment: 0,
          receivedDownpayment: 0
        },
        totalAmount: 0,
        items: [],
        attachments: []
      };
    },

    _normalizeDeliveryMethodKey: function (sRawMethod) {
      var sVal = String(sRawMethod || "").trim().toUpperCase();
      if (sVal === "02" || sVal === "CNC") {
        return "CNC";
      }
      if (sVal === "03" || sVal === "CNP") {
        return "CNP";
      }
      return "CND";
    },

    _getDefaultDeliveryCatalog: function () {
      var oAppState = this.getOwnerComponent() && this.getOwnerComponent().getModel("appState");
      if (oAppState) {
        var aExistingStores = oAppState.getProperty("/delivery/collectionStores");
        var aExistingPoints = oAppState.getProperty("/delivery/pickupPoints");
        if (Array.isArray(aExistingStores) && aExistingStores.length > 0 && Array.isArray(aExistingPoints) && aExistingPoints.length > 0) {
          return {
            collectionStores: JSON.parse(JSON.stringify(aExistingStores)),
            collectionStore: JSON.parse(JSON.stringify(oAppState.getProperty("/delivery/collectionStore") || aExistingStores[0])),
            pickupPoints: JSON.parse(JSON.stringify(aExistingPoints)),
            pickupPoint: JSON.parse(JSON.stringify(oAppState.getProperty("/delivery/pickupPoint") || aExistingPoints[0]))
          };
        }
      }
      var oFallbackModel = models.createAppStateModel(this.getResourceBundle());
      var oDel = oFallbackModel.getProperty("/delivery") || {};
      var aStores = Array.isArray(oDel.collectionStores) ? oDel.collectionStores : [];
      var aPoints = Array.isArray(oDel.pickupPoints) ? oDel.pickupPoints : [];
      return {
        collectionStores: JSON.parse(JSON.stringify(aStores)),
        collectionStore: JSON.parse(JSON.stringify(oDel.collectionStore || aStores[0] || {})),
        pickupPoints: JSON.parse(JSON.stringify(aPoints)),
        pickupPoint: JSON.parse(JSON.stringify(oDel.pickupPoint || aPoints[0] || {}))
      };
    },

    _createDeliveryState: function (sRawMethod, oAddrParts, sFormattedAddress) {
      var sMethodKey = this._normalizeDeliveryMethodKey(sRawMethod);
      var oCatalog = this._getDefaultDeliveryCatalog();
      var oParts = oAddrParts || {};
      var sFmt = String(sFormattedAddress || "").trim();
      var oDelAddr = {
        street: String(oParts.street || "").trim(),
        suburb: String(oParts.suburb || "").trim(),
        city: String(oParts.city || "").trim(),
        region: String(oParts.region || "").trim(),
        province: String(oParts.region || "").trim(),
        postalCode: String(oParts.postalCode || "").trim(),
        country: String(oParts.country || "ZA").trim() || "ZA",
        formatted: sFmt,
        status: sFmt ? "VALIDATED" : "",
        statusState: "Success",
        validated: !!sFmt
      };

      return {
        methodKey: sMethodKey,
        cndExpanded: sMethodKey === "CND",
        cncExpanded: sMethodKey === "CNC",
        cnpExpanded: sMethodKey === "CNP",
        collectionStores: oCatalog.collectionStores,
        collectionStore: oCatalog.collectionStore,
        pickupPoints: oCatalog.pickupPoints,
        pickupPoint: oCatalog.pickupPoint,
        deliveryAddress: oDelAddr,
        shipTo: "",
        shipToName: "",
        shipToPartnerName: "",
        shipToOptions: [],
        shipToAddress: {
          street: "",
          city: "",
          state: "",
          postalCode: "",
          country: "",
          phone: ""
        },
        userSelectedShipTo: false,
        shipToAddressParts: null,
        deliveryPartner: null,
        deliveryAddressUpdatePending: false,
        deliveryAddressUpdateError: "",
        deliveryAddressUpdated: false,
        deliveryAddressCustomerTitle: "",
        deliveryAddressCustomerName: "",
        addressCreatedCustomerNo: ""
      };
    },

    _getSalesOrderManageODataModel: function () {
      var oOwner = this.getOwnerComponent();
      var oModel = (this.getView() && this.getView().getModel("ZSD_SALESORDER_MANAGE_SRV")) ||
                   (oOwner && oOwner.getModel("ZSD_SALESORDER_MANAGE_SRV")) ||
                   (this.getView() && this.getView().getModel("articleOData")) ||
                   (oOwner && oOwner.getModel("articleOData")) ||
                   sap.ui.getCore().getModel("ZSD_SALESORDER_MANAGE_SRV");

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

    _getCustomerOverviewODataModel: function () {
      var oOwner = this.getOwnerComponent();
      var oModel = (this.getView() && this.getView().getModel("ZCUSTOMER_OVERVIEW_SRV")) ||
                   (oOwner && oOwner.getModel("ZCUSTOMER_OVERVIEW_SRV")) ||
                   (this.getView() && this.getView().getModel("customerOverviewOData")) ||
                   (oOwner && oOwner.getModel("customerOverviewOData")) ||
                   sap.ui.getCore().getModel("ZCUSTOMER_OVERVIEW_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZCUSTOMER_OVERVIEW_NEW_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        this.getView().setModel(oModel, "ZCUSTOMER_OVERVIEW_SRV");
        if (oOwner) {
          oOwner.setModel(oModel, "ZCUSTOMER_OVERVIEW_SRV");
        }
      }
      return oModel;
    },

    _getCustomerManageODataModel: function () {
      var oOwner = this.getOwnerComponent();
      var oModel = (this.getView() && this.getView().getModel("ZCRM_CUSTOMER_MANAGE_SRV")) ||
                   (oOwner && oOwner.getModel("ZCRM_CUSTOMER_MANAGE_SRV")) ||
                   sap.ui.getCore().getModel("ZCRM_CUSTOMER_MANAGE_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZCRM_CUSTOMER_MANAGE_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        if (this.getView()) {
          this.getView().setModel(oModel, "ZCRM_CUSTOMER_MANAGE_SRV");
        }
        if (oOwner) {
          oOwner.setModel(oModel, "ZCRM_CUSTOMER_MANAGE_SRV");
        }
      }
      return oModel;
    },

    _loadDropdownsIfNeeded: function () {
      var oView = this.getView();
      var oExisting = oView && oView.getModel("dropdowns");
      if (oExisting && Array.isArray(oExisting.getProperty("/title")) && oExisting.getProperty("/title").length > 1) {
        return;
      }
      var oCustManageModel = this._getCustomerManageODataModel();
      if (!oCustManageModel) {
        return;
      }
      var that = this;
      oCustManageModel.read("/DropDownsSet(userId='259703|01001|ZA')", {
        success: function (oData) {
          if (!oData) {
            return;
          }
          var fnParse = function (val) {
            var aResult = [];
            if (Array.isArray(val)) {
              aResult = val.slice();
            } else if (typeof val === "string") {
              var sTrimmed = val.trim();
              if (sTrimmed.indexOf("[") === 0 || sTrimmed.indexOf("{") === 0) {
                try {
                  var parsed = JSON.parse(sTrimmed);
                  aResult = Array.isArray(parsed) ? parsed : [];
                } catch (e) {
                  aResult = [];
                }
              } else if (sTrimmed) {
                aResult = sTrimmed.split("|").map(function (item) {
                  var aParts = item.split(":");
                  return aParts.length > 1
                    ? { key: aParts[0], text: aParts.slice(1).join(":") }
                    : { key: aParts[0], text: aParts[0] };
                });
              }
            }
            if (!aResult.some(function (item) { return item && item.key === ""; })) {
              aResult.unshift({ key: "", text: "" });
            }
            return aResult;
          };
          var oDropdownModel = new JSONModel({
            title: fnParse(oData.title)
          });
          if (that.getView()) {
            that.getView().setModel(oDropdownModel, "dropdowns");
          }
        },
        error: function () {
          // Keep view working cleanly if dropdown service is unavailable
        }
      });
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

    _toODataYyyyMmDd: function (vDate, sFallbackRaw) {
      if (!vDate) {
        return sFallbackRaw || "";
      }
      var sVal = String(vDate).trim();
      if (/^\d{8}$/.test(sVal)) {
        return sVal;
      }
      var sPad2 = function (n) { return n < 10 ? "0" + n : String(n); };
      var dParsed = null;
      var oIsoMatch = sVal.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (oIsoMatch) {
        return oIsoMatch[1] + oIsoMatch[2] + oIsoMatch[3];
      }
      dParsed = new Date(sVal);
      if (!isNaN(dParsed.getTime())) {
        return dParsed.getFullYear() + sPad2(dParsed.getMonth() + 1) + sPad2(dParsed.getDate());
      }
      return sFallbackRaw || "";
    },

    _mapODataItems: function (aRawItems) {
      if (!Array.isArray(aRawItems)) {
        return [];
      }
      var that = this;
      return aRawItems.map(function (it, idx) {
        var nQty = parseFloat(it.Quantity !== undefined ? it.Quantity : 1);
        var nPrice = parseFloat(it.FinalPrice !== undefined ? it.FinalPrice : 0);
        var nVal = parseFloat(it.NetAmount !== undefined ? it.NetAmount : 0);
        var sItemNo = String(it.ItemNumber || ((idx + 1) * 10));
        return {
          item: String(parseInt(sItemNo, 10)),
          rawItemNumber: sItemNo,
          articleId: it.Product || it.MaterialNumber || "",
          description: it.ProductName || it.Product || "",
          name: it.ProductName || it.Product || "",
          qty: isNaN(nQty) ? 1 : nQty,
          availableQty: !isNaN(parseFloat(it.AvailableQuantity)) ? parseFloat(it.AvailableQuantity) : (isNaN(nQty) ? 1 : nQty),
          um: it.UnitofMeasure || it.UnitofMeasureTxt || that.getText("eaUnit"),
          unitofMeasureTxt: it.UnitofMeasureTxt || it.UnitofMeasure || that.getText("eaUnit"),
          currency: it.Currency || "",
          requestedDeliveryDate: it.RequestedDeliveryDate || "",
          estimatedDeliveryDate: it.EstimatedDeliveryDate || "",
          quantityStatusCode: it.QuantityStatusCode || "",
          deliveryStatusCode: it.DeliveryStatusCode || "",
          imageFlag: it.ImageFlag,
          netPrice: isNaN(nPrice) ? 0 : nPrice,
          netValue: isNaN(nVal) ? 0 : nVal,
          salesPersonId: String(it.Salesper || it.salesper || it.SalesPersonId || it.SalesPersonID || "").trim(),
          site: String(it.Site || it.site || it.Plant || "").trim(),
          itemCat: String(it.Pstyv || it.pstyv || it.PSTYV || it.ItemCategory || it.ItemCat || "").trim(),
          extendedGuarantee: String(it.Extgaurpr || it.extgaurpr || it.ExtendedGuarantee || "").trim(),
          rejReason: String(it.Abgru || it.abgru || it.ABGRU || it.RejectionReason || "").trim(),
          rejReasonText: String(it.Bezei || it.bezei || it.BEZEI || it.RejectionReasonText || "").trim(),
          priceOverride: String(it.Priceoverride || it.priceOverride || "").trim()
        };
      });
    },

    _detectAttachmentInfo: function (item) {
      var sFileName = String((item && (item.FileName || item.fileName || item.Descr || item.AttaId)) || this.getText("attachmentDefaultName")).trim();
      var sLowerName = sFileName.toLowerCase();
      var sRawMime = String((item && (item.MimeType || item.fileType)) || "").trim().toLowerCase();
      var sExplicitExt = String((item && (item.Extension || item.FileExt || item.DocType || item.ObjTp || item.FileType)) || "").trim().toLowerCase();
      var sRawData = String((item && (item.FileData || item.url)) || "").trim();

      var sDataMime = "";
      var sCleanB64 = sRawData;
      if (sRawData.indexOf("data:") === 0) {
        var iComma = sRawData.indexOf(",");
        var sHeader = iComma !== -1 ? sRawData.slice(5, iComma) : "";
        var iSemi = sHeader.indexOf(";");
        sDataMime = (iSemi !== -1 ? sHeader.slice(0, iSemi) : sHeader).trim().toLowerCase();
        sCleanB64 = iComma !== -1 ? sRawData.slice(iComma + 1) : "";
      }
      sCleanB64 = sCleanB64.replace(/\s+/g, "");

      var sMime = sDataMime || (sRawMime && sRawMime !== "document" && sRawMime !== "application/octet-stream" ? sRawMime : "");
      var sDetectedExt = "";

      // Check existing filename extension first
      var aNameExtMatch = sLowerName.match(/(\.[a-z0-9]{2,5})$/);
      if (aNameExtMatch) {
        sDetectedExt = aNameExtMatch[1];
      } else if (sExplicitExt && /^[a-z0-9]{2,5}$/.test(sExplicitExt.replace(/^\./, ""))) {
        sDetectedExt = "." + sExplicitExt.replace(/^\./, "");
      }

      if (sCleanB64) {
        if (sCleanB64.indexOf("JVBERi0") === 0) {
          sMime = "application/pdf";
          sDetectedExt = ".pdf";
        } else if (sCleanB64.indexOf("iVBORw0KGgo") === 0) {
          sMime = "image/png";
          sDetectedExt = ".png";
        } else if (sCleanB64.indexOf("/9j/") === 0) {
          sMime = "image/jpeg";
          sDetectedExt = ".jpg";
        } else if (sCleanB64.indexOf("R0lGOD") === 0) {
          sMime = "image/gif";
          sDetectedExt = ".gif";
        } else if (sCleanB64.indexOf("UklGR") === 0) {
          sMime = "image/webp";
          sDetectedExt = ".webp";
        } else if (sCleanB64.indexOf("Qk") === 0) {
          sMime = "image/bmp";
          sDetectedExt = ".bmp";
        } else if (sCleanB64.indexOf("UEsDB") === 0) {
          if (!sDetectedExt) {
            try {
              var sZipHead = atob(sCleanB64.slice(0, 512));
              if (sZipHead.indexOf("word/") !== -1) {
                sDetectedExt = ".docx";
                sMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
              } else if (sZipHead.indexOf("xl/") !== -1) {
                sDetectedExt = ".xlsx";
                sMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
              } else if (sZipHead.indexOf("ppt/") !== -1) {
                sDetectedExt = ".pptx";
                sMime = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
              } else {
                sDetectedExt = ".zip";
                sMime = sMime || "application/zip";
              }
            } catch (eZip) {
              sDetectedExt = ".zip";
              sMime = sMime || "application/zip";
            }
          } else if (!sMime) {
            sMime = "application/zip";
          }
        } else if (sCleanB64.indexOf("0M8R4KGx") === 0) {
          sDetectedExt = sDetectedExt || ".doc";
          sMime = sMime || "application/msword";
        } else {
          try {
            var sHeadText = atob(sCleanB64.slice(0, 128)).trim().toLowerCase();
            if (sHeadText.indexOf("%pdf-") === 0) {
              sMime = "application/pdf";
              sDetectedExt = ".pdf";
            } else if (sHeadText.indexOf("<svg") !== -1) {
              sMime = "image/svg+xml";
              sDetectedExt = ".svg";
            } else if (!sMime && /^[\x09\x0a\x0d\x20-\x7e]+$/.test(sHeadText) && sHeadText.length > 0) {
              sMime = "text/plain";
              sDetectedExt = sDetectedExt || ".txt";
            }
          } catch (e) {
            // Not valid base64 or binary text; fall back to extension checks
          }
        }
      }

      if (!sMime) {
        var sExtCheck = sDetectedExt || "";
        if (sLowerName.endsWith(".pdf") || sExtCheck === ".pdf") {
          sMime = "application/pdf";
          sDetectedExt = ".pdf";
        } else if (sLowerName.endsWith(".png") || sExtCheck === ".png") {
          sMime = "image/png";
          sDetectedExt = ".png";
        } else if (sLowerName.endsWith(".jpg") || sLowerName.endsWith(".jpeg") || sExtCheck === ".jpg" || sExtCheck === ".jpeg") {
          sMime = "image/jpeg";
          sDetectedExt = sExtCheck || ".jpg";
        } else if (sLowerName.endsWith(".gif") || sExtCheck === ".gif") {
          sMime = "image/gif";
          sDetectedExt = ".gif";
        } else if (sLowerName.endsWith(".webp") || sExtCheck === ".webp") {
          sMime = "image/webp";
          sDetectedExt = ".webp";
        } else if (sLowerName.endsWith(".bmp") || sExtCheck === ".bmp") {
          sMime = "image/bmp";
          sDetectedExt = ".bmp";
        } else if (sLowerName.endsWith(".svg") || sExtCheck === ".svg") {
          sMime = "image/svg+xml";
          sDetectedExt = ".svg";
        } else if (sLowerName.endsWith(".txt") || sExtCheck === ".txt") {
          sMime = "text/plain";
          sDetectedExt = ".txt";
        } else if (sLowerName.endsWith(".csv") || sExtCheck === ".csv") {
          sMime = "text/csv";
          sDetectedExt = ".csv";
        } else if (sLowerName.endsWith(".docx") || sExtCheck === ".docx") {
          sMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
          sDetectedExt = ".docx";
        } else if (sLowerName.endsWith(".xlsx") || sExtCheck === ".xlsx") {
          sMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
          sDetectedExt = ".xlsx";
        } else {
          sMime = "application/octet-stream";
        }
      } else if (!sDetectedExt) {
        if (sMime === "application/pdf") sDetectedExt = ".pdf";
        else if (sMime === "image/png") sDetectedExt = ".png";
        else if (sMime === "image/jpeg") sDetectedExt = ".jpg";
        else if (sMime === "image/gif") sDetectedExt = ".gif";
        else if (sMime === "image/webp") sDetectedExt = ".webp";
        else if (sMime === "image/bmp") sDetectedExt = ".bmp";
        else if (sMime === "image/svg+xml") sDetectedExt = ".svg";
        else if (sMime === "text/plain") sDetectedExt = ".txt";
        else if (sMime === "text/csv") sDetectedExt = ".csv";
      }

      var isPdf = sMime === "application/pdf" || sDetectedExt === ".pdf" || sLowerName.endsWith(".pdf");
      var isImage = sMime.indexOf("image/") === 0 || /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(sLowerName + sDetectedExt);

      if (sDetectedExt && !/\.[a-z0-9]{2,5}$/i.test(sFileName)) {
        sFileName = sFileName + sDetectedExt;
      }

      return {
        fileName: sFileName,
        extension: sDetectedExt,
        extensionLabel: sDetectedExt ? sDetectedExt.replace(/^\./, "").toUpperCase() : "",
        mimeType: sMime,
        isPdf: isPdf,
        isImage: !isPdf && isImage,
        cleanBase64: sCleanB64
      };
    },

    _mapODataAttachments: function (aRawDocs) {
      if (!Array.isArray(aRawDocs)) {
        return [];
      }
      var that = this;
      return aRawDocs.map(function (item, idx) {
        var sAttaId = String(item.AttaId || item.id || "").trim();
        var sDescr = String(item.Descr || item.FileName || item.fileName || sAttaId || that.getText("attachmentIndexedName", [idx + 1])).trim();
        var sFileData = item.FileData || "";
        var oTypeInfo = that._detectAttachmentInfo(item);

        var sUrl = item.url || (item.__metadata && item.__metadata.media_src) || "";
        if (!sUrl && sFileData) {
          if (String(sFileData).indexOf("data:") === 0) {
            sUrl = sFileData;
          } else {
            sUrl = "data:" + oTypeInfo.mimeType + ";base64," + oTypeInfo.cleanBase64;
          }
        }

        var sSize = item.fileSize || item.size || "";
        if (!sSize && oTypeInfo.cleanBase64) {
          var nBytes = Math.round(oTypeInfo.cleanBase64.length * 0.75);
          sSize = nBytes >= 1024 ? that.getText("fileSizeKbFormat", [(nBytes / 1024).toFixed(1)]) : that.getText("fileSizeBytesFormat", [nBytes]);
        }

        return {
          AttaId: sAttaId,
          Descr: oTypeInfo.fileName || sDescr,
          Vbeln: item.Vbeln || "",
          FileData: sFileData,
          id: sAttaId || ("att_" + idx),
          fileName: oTypeInfo.fileName,
          name: oTypeInfo.fileName,
          extension: oTypeInfo.extension,
          extensionLabel: oTypeInfo.extensionLabel,
          fileSize: sSize || that.getText("documentFallbackLabel"),
          size: sSize || that.getText("documentFallbackLabel"),
          fileType: oTypeInfo.mimeType,
          uploadDate: item.uploadDate || item.UploadDate || "",
          isPdf: oTypeInfo.isPdf,
          isImage: oTypeInfo.isImage,
          url: sUrl
        };
      });
    },

    _loadOrderAttachments: function (sOrderId) {
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel || !sOrderId) {
        return;
      }
      var oManageModel = this._getSalesOrderManageODataModel();
      var that = this;

      oManageModel.read("/Doc_viewSet", {
        filters: [new Filter("Vbeln", FilterOperator.EQ, sOrderId)],
        success: function (oDocsData) {
          var aRawDocs = (oDocsData && oDocsData.results) ? oDocsData.results : (Array.isArray(oDocsData) ? oDocsData : []);
          var aMappedDocs = that._mapODataAttachments(aRawDocs);
          oSelectedOrderModel.setProperty("/attachments", aMappedDocs);
          if (that._oEditSnapshot) {
            that._oEditSnapshot.attachments = JSON.parse(JSON.stringify(aMappedDocs));
          }
        },
        error: function () {
          // Keep empty attachments list when no documents are found or endpoint returns non-200
          oSelectedOrderModel.setProperty("/attachments", []);
        }
      });
    },

    _resolveSelectedLineItem: function (sOrderId) {
      var oSalesOrdersModel = this.getOwnerComponent() && this.getOwnerComponent().getModel("salesOrders");
      if (!oSalesOrdersModel) {
        return null;
      }
      var oSelectedLine = oSalesOrdersModel.getProperty("/selectedOrderItem");
      if (oSelectedLine && String(oSelectedLine.salesOrderNo) === String(sOrderId)) {
        return oSelectedLine;
      }
      var aOrders = oSalesOrdersModel.getProperty("/orders") || [];
      for (var i = 0; i < aOrders.length; i++) {
        if (aOrders[i] && String(aOrders[i].salesOrderNo) === String(sOrderId)) {
          return aOrders[i];
        }
      }
      return null;
    },

    _loadCustomerDetails: function (sBpId, sCountry) {
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      var sTrimmedBp = String(sBpId || "").trim();
      if (!oSelectedOrderModel || !sTrimmedBp) {
        return;
      }
      if (this._sLoadedCustomerBp === sTrimmedBp) {
        return;
      }
      this._sLoadedCustomerBp = sTrimmedBp;

      if (!oSelectedOrderModel.getProperty("/customerBp")) {
        oSelectedOrderModel.setProperty("/customerBp", sTrimmedBp);
      }

      var oCustomerModel = this._getCustomerOverviewODataModel();
      var sCountryCode = String(sCountry || "ZA").trim() || "ZA";
      var that = this;

      oCustomerModel.read("/CustomerSet", {
        filters: [
          new Filter("Country", FilterOperator.EQ, sCountryCode),
          new Filter("BpId", FilterOperator.EQ, sTrimmedBp)
        ],
        success: function (oCustData) {
          var aResults = (oCustData && oCustData.results)
            ? oCustData.results
            : (Array.isArray(oCustData) ? oCustData : (oCustData && oCustData.BpId ? [oCustData] : []));
          var oCust = aResults[0];
          if (!oCust) {
            return;
          }

          var sCustBp = String(oCust.BpId || sTrimmedBp || "").trim();
          var sFullName = String(oCust.CustomerName || ((oCust.fname || "") + " " + (oCust.sname || "")).trim() || oCust.coName || "").trim();
          var sIdNo = String(oCust.IdNo || oCust.coRegNumber || "").trim();
          var sContactNo = String(oCust.cellno || oCust.Telephone || "").trim();
          var sEmail = String(oCust.Email || "").trim();

          if (sCustBp) {
            oSelectedOrderModel.setProperty("/customerBp", sCustBp);
          }
          if (sFullName) {
            oSelectedOrderModel.setProperty("/customerName", sFullName);
          }
          oSelectedOrderModel.setProperty("/customerIdNumber", sIdNo);
          oSelectedOrderModel.setProperty("/customerMobile", sContactNo);
          oSelectedOrderModel.setProperty("/customerEmail", sEmail);
          if (sCustBp) {
            var sDisplayName = sFullName || oSelectedOrderModel.getProperty("/customerName") || "";
            oSelectedOrderModel.setProperty("/soldToParty", sDisplayName ? (sCustBp + " - " + sDisplayName) : sCustBp);
          }

          if (that._oEditSnapshot) {
            that._oEditSnapshot.customerBp = oSelectedOrderModel.getProperty("/customerBp");
            that._oEditSnapshot.customerName = oSelectedOrderModel.getProperty("/customerName");
            that._oEditSnapshot.customerIdNumber = sIdNo;
            that._oEditSnapshot.customerMobile = sContactNo;
            that._oEditSnapshot.customerEmail = sEmail;
            that._oEditSnapshot.soldToParty = oSelectedOrderModel.getProperty("/soldToParty");
          }
        },
        error: function () {
          // Keep any customer info already populated from SalesOrders
        }
      });
    },

    _extractVsbedInfo: function (oRaw) {
      var sKey = String(
        (oRaw && (
          oRaw.Vsbed !== undefined ? oRaw.Vsbed :
          (oRaw.VSBED !== undefined ? oRaw.VSBED : oRaw.vsbed)
        )) || ""
      ).trim();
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

      var sDisplay = sDesc || sKey;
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
      var oManageModel = this._getSalesOrderManageODataModel();
      var that = this;
      this._oVsbedDescPromise = new Promise(function (resolve) {
        var fnInspectAndLoad = function () {
          var oMeta = oManageModel && oManageModel.getServiceMetadata && oManageModel.getServiceMetadata();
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
          oManageModel.read("/" + sEntitySetName, {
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

        if (oManageModel && typeof oManageModel.metadataLoaded === "function") {
          oManageModel.metadataLoaded().then(fnInspectAndLoad, function () {
            that._mVsbedDescMap = that._mVsbedDescMap || {};
            resolve(that._mVsbedDescMap);
          });
        } else {
          fnInspectAndLoad();
        }
      });
      return this._oVsbedDescPromise;
    },

    _loadOrderTypeDescriptions: function () {
      if (this._oOrderTypeDescPromise) {
        return this._oOrderTypeDescPromise;
      }
      var oManageModel = this._getSalesOrderManageODataModel();
      var that = this;
      this._oOrderTypeDescPromise = new Promise(function (resolve) {
        if (!oManageModel) {
          that._mOrderTypeDescMap = that._mOrderTypeDescMap || {};
          resolve(that._mOrderTypeDescMap);
          return;
        }
        oManageModel.read("/SalesordertypeSet", {
          success: function (oData) {
            var mMap = {};
            var aResults = (oData && oData.results) ? oData.results : (Array.isArray(oData) ? oData : []);
            aResults.forEach(function (item) {
              var sKey = String((item && (item.salesordertype || item.Salesordertype || item.SalesOrdType)) || "").trim();
              var sDesc = String((item && (item.sodesp || item.Sodesp || item.SODESP)) || "").trim();
              if (sKey && sDesc) {
                mMap[sKey] = sDesc;
                mMap[sKey.toUpperCase()] = sDesc;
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

    _loadOrgStructDescriptions: function () {
      if (this._oOrgStructDescPromise) {
        return this._oOrgStructDescPromise;
      }
      var oManageModel = this._getSalesOrderManageODataModel();
      var that = this;
      this._oOrgStructDescPromise = new Promise(function (resolve) {
        if (!oManageModel) {
          that._mSalesOrgMap = that._mSalesOrgMap || {};
          resolve(that._mSalesOrgMap);
          return;
        }
        oManageModel.read("/orgstructSet", {
          success: function (oData) {
            var mMap = {};
            var aResults = (oData && oData.results) ? oData.results : (Array.isArray(oData) ? oData : []);
            aResults.forEach(function (item) {
              if (!item || typeof item !== "object") {
                return;
              }
              var sKey = String((item.Salesorg !== undefined ? item.Salesorg : (item.salesorg || item.SalesOrg || item.SalesOrganization)) || "").trim();
              var sDesc = String((item.Orgtext !== undefined ? item.Orgtext : (item.orgtext || item.OrgText)) || "").trim();
              if (!sKey) {
                return;
              }
              var oEntry = { key: sKey, text: sDesc };
              if (!mMap[sKey] || (!mMap[sKey].text && sDesc)) {
                mMap[sKey] = oEntry;
                mMap[sKey.toUpperCase()] = oEntry;
              }
            });
            that._mSalesOrgMap = mMap;
            resolve(mMap);
          },
          error: function () {
            that._mSalesOrgMap = that._mSalesOrgMap || {};
            resolve(that._mSalesOrgMap);
          }
        });
      });
      return this._oOrgStructDescPromise;
    },

    _formatSalesOrgDisplay: function (sSalesOrg, sFallbackOrgText) {
      var sRawCode = String(sSalesOrg || "").trim();
      var sFallbackText = String(sFallbackOrgText || "").trim();
      var oEntry = (this._mSalesOrgMap && sRawCode)
        ? (this._mSalesOrgMap[sRawCode] || this._mSalesOrgMap[sRawCode.toUpperCase()] || null)
        : null;
      var sKey = (oEntry && oEntry.key) ? oEntry.key : sRawCode;
      var sText = (oEntry && oEntry.text) ? oEntry.text : sFallbackText;

      if (sKey && sText) {
        if (sText.indexOf(sKey + " - ") === 0) {
          return sText;
        }
        return sText.toUpperCase() !== sKey.toUpperCase() ? (sKey + " - " + sText) : sKey;
      }
      return sKey || sText;
    },

    _formatOrderTypeInfo: function (sOrderType, sSodesp, sFallbackName) {
      var sCode = String(sOrderType || "").trim();
      var sRawSodesp = String(sSodesp || "").trim();
      var sSodespUpper = sRawSodesp.toUpperCase();
      var sSodespDesc = (sRawSodesp && sSodespUpper !== "CND" && sSodespUpper !== "CNC" && sSodespUpper !== "CNP")
        ? sRawSodesp
        : "";
      var sMapDesc = (this._mOrderTypeDescMap && sCode)
        ? (this._mOrderTypeDescMap[sCode] || this._mOrderTypeDescMap[sCode.toUpperCase()] || "")
        : "";
      var mOrderTypeNames = {
        "ZOR": this.getText("orderTypeZORName"),
        "ZDL": this.getText("orderTypeZDLName"),
        "ZSP": this.getText("orderTypeZSPName")
      };
      var sOrderTypeName = sMapDesc || sSodespDesc || String(sFallbackName || "").trim() || mOrderTypeNames[sCode] || "";
      var sOrderTypeDesc = sCode
        ? ((sOrderTypeName && sOrderTypeName.toUpperCase() !== sCode.toUpperCase())
            ? (sCode + " - " + sOrderTypeName)
            : sCode)
        : sOrderTypeName;
      return {
        code: sCode,
        name: sOrderTypeName,
        display: sOrderTypeDesc
      };
    },

    _mapODataSalesOrderDetail: function (oRaw, sFallbackOrderId) {
      var sSoNo = String((oRaw && (oRaw.SalesOrderNumber || oRaw.salesOrderNo)) || sFallbackOrderId || "").trim();
      var oOrderTypeInfo = this._formatOrderTypeInfo(
        oRaw && oRaw.SalesOrdType,
        oRaw && oRaw.SODESP
      );
      var sOrderType = oOrderTypeInfo.code;
      var sOrderTypeName = oOrderTypeInfo.name;
      var sOrderTypeDesc = oOrderTypeInfo.display;

      var sRawStatus = String((oRaw && oRaw.Status) || "").trim();
      var sStatus = sRawStatus;
      var sStatusState = "None";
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
      } else if (sRawStatus) {
        sStatusState = "Success";
      }

      var oVsbedInfo = this._extractVsbedInfo(oRaw);
      var sDeliveryMethod = oVsbedInfo.key;
      var sDeliveryMethodDesc = oVsbedInfo.desc;
      var sDeliveryMethodTitle = oVsbedInfo.display;
      var sDeliveryType = oVsbedInfo.key;

      var fTotal = parseFloat(oRaw && (oRaw.GrandTotal || oRaw.TotalAmount));
      if (isNaN(fTotal)) {
        fTotal = 0;
      }
      var fVat = parseFloat(oRaw && oRaw.Tax);
      if (isNaN(fVat)) {
        fVat = 0;
      }
      var fFreight = parseFloat(oRaw && oRaw.Freight);
      if (isNaN(fFreight)) {
        fFreight = 0;
      }
      var fNetValue = Math.max(0, +(fTotal - fVat - fFreight).toFixed(2));

      var aFormattedAddr = [
        oRaw && oRaw.FormattedAddress1,
        oRaw && oRaw.FormattedAddress2,
        oRaw && oRaw.FormattedAddress3,
        oRaw && oRaw.FormattedAddress4,
        oRaw && oRaw.FormattedAddress5,
        oRaw && oRaw.FormattedAddress6,
        oRaw && oRaw.FormattedAddress7,
        oRaw && oRaw.FormattedAddress8,
        oRaw && oRaw.FormattedAddress9
      ].filter(Boolean);

      var aShipToAddr = [
        oRaw && oRaw.ShipToAddressLine1,
        oRaw && oRaw.ShipToAddressLine2,
        oRaw && oRaw.ShipToCity,
        oRaw && oRaw.ShipToRegion,
        oRaw && oRaw.ShipToPostalCode,
        oRaw && oRaw.ShipToCountry
      ].filter(Boolean);

      var sDeliveryAddress = aFormattedAddr.length > 0 ? aFormattedAddr.join(", ") : aShipToAddr.join(", ");

      var sCustomerBp = String((oRaw && (oRaw.CustomerID || oRaw.Payee || oRaw.ShipToPartnerID)) || "").trim();
      var sCustomerName = String((oRaw && (oRaw.CustomerName || oRaw.ShipToPartnerName || oRaw.ShipToContact)) || "").trim();

      var aRawItems = (oRaw && oRaw.OrderItemSet && Array.isArray(oRaw.OrderItemSet.results))
        ? oRaw.OrderItemSet.results
        : ((oRaw && Array.isArray(oRaw.OrderItemSet)) ? oRaw.OrderItemSet : []);
      var aMappedItems = this._mapODataItems(aRawItems);

      if (fNetValue === 0 && aMappedItems.length > 0) {
        fNetValue = aMappedItems.reduce(function (sum, it) {
          return sum + (Number(it.netValue) || 0);
        }, 0);
      }

      var sSalesOrg = String((oRaw && (oRaw.SalesOrganization || oRaw.Salesorg)) || "").trim();
      var sSalesOrgDisplay = this._formatSalesOrgDisplay(sSalesOrg, oRaw && (oRaw.Orgtext || oRaw.orgtext));

      var fnParseSapNumber = function (vVal) {
        if (vVal === undefined || vVal === null) {
          return NaN;
        }
        var sRaw = String(vVal).trim();
        if (!sRaw) {
          return NaN;
        }
        var bNeg = false;
        if (sRaw.slice(-1) === "-") {
          bNeg = true;
          sRaw = sRaw.slice(0, -1).trim();
        } else if (sRaw.charAt(0) === "-") {
          bNeg = true;
          sRaw = sRaw.slice(1).trim();
        }
        sRaw = sRaw.replace(/\s+/g, "");
        if (sRaw.indexOf(",") !== -1 && sRaw.indexOf(".") !== -1) {
          sRaw = sRaw.replace(/,/g, "");
        } else if (sRaw.indexOf(",") !== -1) {
          if (/,\d{1,3}$/.test(sRaw) && sRaw.split(",").length === 2) {
            sRaw = sRaw.replace(",", ".");
          } else {
            sRaw = sRaw.replace(/,/g, "");
          }
        }
        var fParsed = parseFloat(sRaw);
        if (isNaN(fParsed)) {
          return NaN;
        }
        return bNeg ? -Math.abs(fParsed) : fParsed;
      };

      var fnPickFirstDefined = function (obj, aKeys) {
        if (!obj) {
          return undefined;
        }
        for (var i = 0; i < aKeys.length; i++) {
          var vCandidate = obj[aKeys[i]];
          if (vCandidate !== undefined && vCandidate !== null && String(vCandidate).trim() !== "") {
            return vCandidate;
          }
        }
        return undefined;
      };

      var sPosTransaction = String((oRaw && (oRaw.PosTransaction || oRaw.POSTransaction)) || "").trim();
      var fReqDown = fnParseSapNumber(fnPickFirstDefined(oRaw, ["Reqdp", "reqdp", "REQDP", "RequestedDownpayment"]));
      var fRecDown = fnParseSapNumber(fnPickFirstDefined(oRaw, ["Rcvddp", "rcvddp", "RCVDDP", "ReceivedDownpayment"]));

      return {
        salesOrderNo: sSoNo,
        orderDate: this._formatODataDate(oRaw && oRaw.OrderDate),
        requestedDeliveryDate: this._formatODataDate(oRaw && oRaw.RequestedDate),
        status: sStatus,
        statusState: sStatusState,
        customerName: sCustomerName,
        customerBp: sCustomerBp,
        customerIdNumber: String((oRaw && oRaw.CustomerIdNumber) || "").trim(),
        customerMobile: String((oRaw && oRaw.CustomerMobile) || "").trim(),
        customerEmail: String((oRaw && oRaw.CustomerEmail) || "").trim(),
        soldToParty: sCustomerBp ? (sCustomerName ? (sCustomerBp + " - " + sCustomerName) : sCustomerBp) : sCustomerName,
        shipToParty: String((oRaw && oRaw.ShipToPartnerID) || sCustomerBp || "").trim(),
        orderType: sOrderType,
        orderTypeName: sOrderTypeName,
        orderTypeDesc: sOrderTypeDesc,
        tvLicenseType: (function () {
          var sCode = String((oRaw && (oRaw.Tvlicensetype || oRaw.TvLicenseType || oRaw.tvlicensetype || oRaw.tvLicenseType || oRaw.TvLicType)) || "").trim();
          if (sCode === "00") {
            return "";
          }
          var sDesc = String((oRaw && (oRaw.Tvlicensedesc || oRaw.Tvlicensedescr || oRaw.TvLicenseDesc || oRaw.tvlicensedesc || oRaw.tvlicensedescr || oRaw.tvLicenseDesc)) || "").trim();
          if (sCode) {
            return (sDesc && sDesc.toUpperCase() !== sCode.toUpperCase()) ? (sCode + " - " + sDesc) : sCode;
          }
          return sDesc;
        })(),
        poNumber: String((oRaw && oRaw.PO) || "").trim(),
        salesOrg: sSalesOrgDisplay,
        paymentTerms: String((oRaw && oRaw.PaymentTerms) || "").trim(),
        deliveryMethod: sDeliveryMethod,
        deliveryMethodKey: this._normalizeDeliveryMethodKey(sDeliveryMethod),
        deliveryMethodDesc: sDeliveryMethodDesc,
        deliveryMethodTitle: sDeliveryMethodTitle,
        deliveryType: sDeliveryType,
        deliveryAddress: sDeliveryAddress,
        delivery: (function () {
          var oDelState = this._createDeliveryState(sDeliveryMethod, {
            street: oRaw && oRaw.ShipToAddressLine1,
            suburb: oRaw && oRaw.ShipToAddressLine2,
            city: oRaw && oRaw.ShipToCity,
            region: oRaw && oRaw.ShipToRegion,
            postalCode: oRaw && oRaw.ShipToPostalCode,
            country: (oRaw && oRaw.ShipToCountry) || "ZA"
          }, sDeliveryAddress);
          var sInitShipTo = String((oRaw && oRaw.ShipToPartnerID) || sCustomerBp || "").trim();
          var sInitShipToName = String((oRaw && (oRaw.ShipToPartnerName || oRaw.ShipToContact)) || sCustomerName || "").trim();
          oDelState.shipTo = sInitShipTo;
          oDelState.shipToPartnerName = sInitShipToName;
          oDelState.shipToName = (sInitShipTo && sInitShipToName && sInitShipToName.indexOf(sInitShipTo) !== 0)
            ? (sInitShipTo + " - " + sInitShipToName)
            : (sInitShipToName || sInitShipTo);
          oDelState.deliveryPartner = sInitShipTo || null;
          return oDelState;
        }.bind(this))(),
        supplyingSite: String((oRaw && oRaw.SupplyingSite) || "").trim(),
        shippingPoint: String((oRaw && oRaw.ShippingPoint) || "").trim(),
        carrier: String((oRaw && oRaw.ShippingCarrier) || "").trim(),
        incoterms: String((oRaw && oRaw.ShippingIncoTerms) || "").trim(),
        shippingInstructions: String((oRaw && oRaw.ShipmentInstruction) || "").trim(),
        notesToReceiver: String((oRaw && oRaw.NotesToReceiver) || "").trim(),
        shipmentPriority: String((oRaw && oRaw.ShipmentPriority) || "").trim(),
        shipmentPriorityText: String((oRaw && (oRaw.ShipmentPriorityText || oRaw.ShipmentPriority)) || "").trim(),
        posTransaction: sPosTransaction,
        deliveryBlock: String((oRaw && (oRaw.Lifsk || oRaw.lifsk || oRaw.LIFSK || oRaw.DeliveryBlock)) || "").trim(),
        deliveryBlockText: String((oRaw && (oRaw.Vtext || oRaw.vtext || oRaw.VTEXT || oRaw.DeliveryBlockText)) || "").trim(),
        deliveryBlockDisplay: this._formatDeliveryBlockDisplay(
          oRaw && (oRaw.Lifsk || oRaw.lifsk || oRaw.LIFSK || oRaw.DeliveryBlock),
          oRaw && (oRaw.Vtext || oRaw.vtext || oRaw.VTEXT || oRaw.DeliveryBlockText)
        ),
        currency: String((oRaw && oRaw.Currency) || "").trim(),
        pricing: {
          netValue: fNetValue,
          discounts: 0,
          vat: fVat,
          deliveryFee: fFreight,
          total: fTotal
        },
        financial: {
          totalPriceInclTax: fTotal,
          requestedDownpayment: isNaN(fReqDown) ? "" : fReqDown,
          receivedDownpayment: isNaN(fRecDown) ? "" : fRecDown
        },
        totalAmount: fTotal,
        items: aMappedItems,
        attachments: []
      };
    },

    _formatDeliveryBlockDisplay: function (sLifsk, sVtext) {
      var sCode = String(sLifsk || "").trim();
      var sDesc = String(sVtext || "").trim();
      if (sCode && sDesc) {
        if (sDesc.indexOf(sCode + " - ") === 0) {
          return sDesc;
        }
        return sCode === sDesc ? sCode : (sCode + " - " + sDesc);
      }
      if (sCode || sDesc) {
        return sCode || sDesc;
      }
      return this.getText("deliveryBlockNotBlocked");
    },

    _isRequestedDownpaymentZero: function (vReqDown) {
      if (vReqDown === undefined || vReqDown === null || String(vReqDown).trim() === "") {
        return true;
      }
      var nVal = Number(vReqDown);
      return !isNaN(nVal) && nVal === 0;
    },

    _syncUiEditFlags: function (oOrderData) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (!oUiModel) {
        return;
      }
      var sPos = oOrderData ? String(oOrderData.posTransaction || "").trim() : "";
      var vReqDown = oOrderData && oOrderData.financial ? oOrderData.financial.requestedDownpayment : 0;
      oUiModel.setProperty("/isPosBlank", !sPos);
      oUiModel.setProperty("/isZeroRequestedDownpayment", this._isRequestedDownpaymentZero(vReqDown));
    },

    _onRouteMatched: function (oEvent) {
      var sOrderId = oEvent.getParameter("arguments").orderId;
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel) {
        oSelectedOrderModel = new JSONModel(this._createEmptyOrderModel(sOrderId));
        this.getView().setModel(oSelectedOrderModel, "selectedOrder");
      } else {
        oSelectedOrderModel.setData(this._createEmptyOrderModel(sOrderId));
      }

      var oUiModel = this.getView().getModel("ui");
      if (oUiModel) {
        oUiModel.setProperty("/isEditMode", false);
        oUiModel.setProperty("/isPosBlank", true);
        oUiModel.setProperty("/isZeroRequestedDownpayment", false);
      }

      var oTabs = this.byId("orderDetailTabs");
      if (oTabs) {
        oTabs.setSelectedKey("tabCartSummary");
      }

      if (!sOrderId) {
        return;
      }

      var oManageModel = this._getSalesOrderManageODataModel();
      var oPage = this.byId("salesOrderDetailPage");
      if (oPage) {
        oPage.setBusyIndicatorDelay(0);
        oPage.setBusy(true);
      }

      var sEntityPath = "/SalesOrders('" + encodeURIComponent(sOrderId) + "')";
      var that = this;
      this._oRawSalesOrder = null;
      this._oEditSnapshot = null;
      this._sLoadedCustomerBp = "";

      var oSelectedLineItem = this._resolveSelectedLineItem(sOrderId);
      if (oSelectedLineItem) {
        var sInitDelBlock = String(oSelectedLineItem.deliveryBlock || "").trim();
        var sInitDelBlockText = String(oSelectedLineItem.deliveryBlockText || "").trim();
        if (sInitDelBlock || sInitDelBlockText) {
          oSelectedOrderModel.setProperty("/deliveryBlock", sInitDelBlock);
          oSelectedOrderModel.setProperty("/deliveryBlockText", sInitDelBlockText);
          oSelectedOrderModel.setProperty("/deliveryBlockDisplay", this._formatDeliveryBlockDisplay(sInitDelBlock, sInitDelBlockText));
        }
      }
      var sInitialBp = (oSelectedLineItem && oSelectedLineItem.customerBp) ? String(oSelectedLineItem.customerBp).trim() : "";
      var sInitialCountry = (oSelectedLineItem && oSelectedLineItem.country) ? String(oSelectedLineItem.country).trim() : "ZA";
      if (sInitialBp) {
        oSelectedOrderModel.setProperty("/customerBp", sInitialBp);
        this._loadCustomerDetails(sInitialBp, sInitialCountry);
      }

      this._loadVsbedDescriptions();
      this._loadOrderTypeDescriptions();
      this._loadOrgStructDescriptions();

      oManageModel.read(sEntityPath, {
        success: function (oData) {
          if (oPage) {
            oPage.setBusy(false);
          }
          if (!oData) {
            return;
          }
          that._oRawSalesOrder = oData;
          var aCurrentAttachments = oSelectedOrderModel.getProperty("/attachments") || [];
          var sPrevBp = oSelectedOrderModel.getProperty("/customerBp") || sInitialBp;
          var sPrevName = oSelectedOrderModel.getProperty("/customerName");
          var sPrevIdNo = oSelectedOrderModel.getProperty("/customerIdNumber");
          var sPrevMobile = oSelectedOrderModel.getProperty("/customerMobile");
          var sPrevEmail = oSelectedOrderModel.getProperty("/customerEmail");

          var oMapped = that._mapODataSalesOrderDetail(oData, sOrderId);
          if (!oMapped.customerBp && sPrevBp) {
            oMapped.customerBp = sPrevBp;
          }
          if (!oMapped.customerName && sPrevName) {
            oMapped.customerName = sPrevName;
          }
          if (!oMapped.customerIdNumber && sPrevIdNo) {
            oMapped.customerIdNumber = sPrevIdNo;
          }
          if (!oMapped.customerMobile && sPrevMobile) {
            oMapped.customerMobile = sPrevMobile;
          }
          if (!oMapped.customerEmail && sPrevEmail) {
            oMapped.customerEmail = sPrevEmail;
          }
          if (oMapped.customerBp) {
            oMapped.soldToParty = oMapped.customerName ? (oMapped.customerBp + " - " + oMapped.customerName) : oMapped.customerBp;
          }
          if (oSelectedLineItem) {
            var sFallbackTvLic = String(oSelectedLineItem.tvLicenseDisplay || oSelectedLineItem.tvLicenseType || "").trim();
            if (sFallbackTvLic === "00" || sFallbackTvLic.indexOf("00 - ") === 0) {
              sFallbackTvLic = "";
            }
            if (sFallbackTvLic && (!oMapped.tvLicenseType || (sFallbackTvLic.indexOf(" - ") !== -1 && oMapped.tvLicenseType.indexOf(" - ") === -1))) {
              oMapped.tvLicenseType = sFallbackTvLic;
            }
            var sFallbackDelDesc = String(oSelectedLineItem.deliveryMethodDesc || "").trim();
            if (!sFallbackDelDesc && oSelectedLineItem.deliveryMethodDisplay && String(oSelectedLineItem.deliveryMethodDisplay).indexOf(" - ") !== -1) {
              sFallbackDelDesc = String(oSelectedLineItem.deliveryMethodDisplay).split(" - ").slice(1).join(" - ").trim();
            }
            if (sFallbackDelDesc && oMapped.deliveryMethod && !oMapped.deliveryMethodDesc &&
                String(oSelectedLineItem.deliveryMethod || "").trim() === oMapped.deliveryMethod) {
              oMapped.deliveryMethodDesc = sFallbackDelDesc;
              oMapped.deliveryMethodTitle = sFallbackDelDesc;
            }
            var sFallbackDelBlock = String(oSelectedLineItem.deliveryBlock || "").trim();
            var sFallbackDelBlockText = String(oSelectedLineItem.deliveryBlockText || "").trim();
            if (!oMapped.deliveryBlock && !oMapped.deliveryBlockText && (sFallbackDelBlock || sFallbackDelBlockText)) {
              oMapped.deliveryBlock = sFallbackDelBlock;
              oMapped.deliveryBlockText = sFallbackDelBlockText;
            } else if (oMapped.deliveryBlock && !oMapped.deliveryBlockText && sFallbackDelBlock === oMapped.deliveryBlock && sFallbackDelBlockText) {
              oMapped.deliveryBlockText = sFallbackDelBlockText;
            } else if (!oMapped.deliveryBlock && oMapped.deliveryBlockText && sFallbackDelBlockText === oMapped.deliveryBlockText && sFallbackDelBlock) {
              oMapped.deliveryBlock = sFallbackDelBlock;
            }
            var sFallbackOrderTypeName = String(oSelectedLineItem.orderTypeName || "").trim();
            if (!sFallbackOrderTypeName && oSelectedLineItem.orderTypeDisplay && String(oSelectedLineItem.orderTypeDisplay).indexOf(" - ") !== -1) {
              sFallbackOrderTypeName = String(oSelectedLineItem.orderTypeDisplay).split(" - ").slice(1).join(" - ").trim();
            }
            if (oMapped.orderType && (!oMapped.orderTypeName || oMapped.orderTypeDesc === oMapped.orderType)) {
              var oOtFallback = that._formatOrderTypeInfo(oMapped.orderType, oData && oData.SODESP, sFallbackOrderTypeName);
              if (oOtFallback.name) {
                oMapped.orderTypeName = oOtFallback.name;
                oMapped.orderTypeDesc = oOtFallback.display;
              }
            }
            oMapped.deliveryBlockDisplay = that._formatDeliveryBlockDisplay(oMapped.deliveryBlock, oMapped.deliveryBlockText);
          }
          if (aCurrentAttachments.length > 0 && (!oMapped.attachments || oMapped.attachments.length === 0)) {
            oMapped.attachments = aCurrentAttachments;
          }
          oSelectedOrderModel.setData(oMapped);
          that._syncUiEditFlags(oMapped);

          var sResolvedBp = oMapped.customerBp || sInitialBp;
          var sResolvedCountry = (oData && oData.ShipToCountry) || sInitialCountry || "ZA";
          if (sResolvedBp) {
            that._loadCustomerDetails(sResolvedBp, sResolvedCountry);
          }

          if (!oMapped.items || oMapped.items.length === 0) {
            oManageModel.read(sEntityPath + "/OrderItemSet", {
              success: function (oItemsData) {
                var aRaw = (oItemsData && oItemsData.results) ? oItemsData.results : (Array.isArray(oItemsData) ? oItemsData : []);
                var aMappedItems = that._mapODataItems(aRaw);
                oSelectedOrderModel.setProperty("/items", aMappedItems);
                if (oSelectedOrderModel.getProperty("/pricing/netValue") === 0 && aMappedItems.length > 0) {
                  var fSum = aMappedItems.reduce(function (sum, it) {
                    return sum + (Number(it.netValue) || 0);
                  }, 0);
                  oSelectedOrderModel.setProperty("/pricing/netValue", fSum);
                }
                that._oEditSnapshot = JSON.parse(JSON.stringify(oSelectedOrderModel.getData()));
              },
              error: function (oError) {
                that._showBackendError(oError, that.getText("salesOrderItemsErrorTitle"));
              }
            });
          } else {
            that._oEditSnapshot = JSON.parse(JSON.stringify(oSelectedOrderModel.getData()));
          }

          if (that._oVsbedDescPromise) {
            that._oVsbedDescPromise.then(function () {
              if (!that._oRawSalesOrder) {
                return;
              }
              var oUpdatedVsbed = that._extractVsbedInfo(that._oRawSalesOrder);
              if (oUpdatedVsbed.key && oUpdatedVsbed.desc && !oSelectedOrderModel.getProperty("/deliveryMethodDesc")) {
                oSelectedOrderModel.setProperty("/deliveryMethodDesc", oUpdatedVsbed.desc);
                oSelectedOrderModel.setProperty("/deliveryMethodTitle", oUpdatedVsbed.display);
                if (that._oEditSnapshot) {
                  that._oEditSnapshot.deliveryMethodDesc = oUpdatedVsbed.desc;
                  that._oEditSnapshot.deliveryMethodTitle = oUpdatedVsbed.display;
                }
              }
            });
          }
          if (that._oOrderTypeDescPromise) {
            that._oOrderTypeDescPromise.then(function () {
              if (!that._oRawSalesOrder) {
                return;
              }
              var oUpdatedOt = that._formatOrderTypeInfo(
                that._oRawSalesOrder.SalesOrdType || oSelectedOrderModel.getProperty("/orderType"),
                that._oRawSalesOrder.SODESP,
                oSelectedOrderModel.getProperty("/orderTypeName")
              );
              if (oUpdatedOt.display && oUpdatedOt.display !== oSelectedOrderModel.getProperty("/orderTypeDesc")) {
                oSelectedOrderModel.setProperty("/orderTypeName", oUpdatedOt.name);
                oSelectedOrderModel.setProperty("/orderTypeDesc", oUpdatedOt.display);
                if (that._oEditSnapshot) {
                  that._oEditSnapshot.orderTypeName = oUpdatedOt.name;
                  that._oEditSnapshot.orderTypeDesc = oUpdatedOt.display;
                }
              }
            });
          }
          if (that._oOrgStructDescPromise) {
            that._oOrgStructDescPromise.then(function () {
              if (!that._oRawSalesOrder) {
                return;
              }
              var sUpdatedSalesOrg = that._formatSalesOrgDisplay(
                that._oRawSalesOrder.SalesOrganization || that._oRawSalesOrder.Salesorg || oSelectedOrderModel.getProperty("/salesOrg"),
                that._oRawSalesOrder.Orgtext || that._oRawSalesOrder.orgtext
              );
              if (sUpdatedSalesOrg && sUpdatedSalesOrg !== oSelectedOrderModel.getProperty("/salesOrg")) {
                oSelectedOrderModel.setProperty("/salesOrg", sUpdatedSalesOrg);
                if (that._oEditSnapshot) {
                  that._oEditSnapshot.salesOrg = sUpdatedSalesOrg;
                }
              }
            });
          }
        },
        error: function (oError) {
          if (oPage) {
            oPage.setBusy(false);
          }
          that._showBackendError(oError, that.getText("salesOrderDetailErrorTitle"));
        }
      });

      this._loadOrderAttachments(sOrderId);
    },

    onNavBack: function () {
      var oHistory = History.getInstance();
      var sPreviousHash = oHistory.getPreviousHash();
      if (sPreviousHash !== undefined) {
        window.history.go(-1);
      } else {
        this.getRouter().navTo("salesOrderList", {}, true);
      }
    },

    onEditOrder: function () {
      this._loadDropdownsIfNeeded();
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (oSelectedOrderModel) {
        var oData = oSelectedOrderModel.getData();
        if (!oData.delivery || !Array.isArray(oData.delivery.collectionStores) || oData.delivery.collectionStores.length === 0) {
          oData.delivery = this._createDeliveryState(
            oData.deliveryMethod,
            oData.delivery && oData.delivery.deliveryAddress,
            oData.deliveryAddress
          );
          oSelectedOrderModel.setProperty("/delivery", oData.delivery);
        }
        var sMethodKey = this._normalizeDeliveryMethodKey(oData.deliveryMethod);
        oSelectedOrderModel.setProperty("/deliveryMethodKey", sMethodKey);
        oSelectedOrderModel.setProperty("/delivery/methodKey", sMethodKey);
        oSelectedOrderModel.setProperty("/delivery/cndExpanded", sMethodKey === "CND");
        oSelectedOrderModel.setProperty("/delivery/cncExpanded", sMethodKey === "CNC");
        oSelectedOrderModel.setProperty("/delivery/cnpExpanded", sMethodKey === "CNP");
        if (!oSelectedOrderModel.getProperty("/delivery/shipTo")) {
          var sFallbackShip = String(oData.shipToParty || oData.customerBp || "").trim();
          if (sFallbackShip) {
            oSelectedOrderModel.setProperty("/delivery/shipTo", sFallbackShip);
          }
        }

        this._oEditSnapshot = JSON.parse(JSON.stringify(oSelectedOrderModel.getData()));
        this._syncUiEditFlags(oSelectedOrderModel.getData());
        var bZeroReqDown = this._isRequestedDownpaymentZero(oSelectedOrderModel.getProperty("/financial/requestedDownpayment"));
        var sSupplyingSite = String(oSelectedOrderModel.getProperty("/supplyingSite") || "").trim();
        if (!bZeroReqDown && sSupplyingSite && sSupplyingSite.length <= 4) {
          var aItems = oSelectedOrderModel.getProperty("/items") || [];
          var bChanged = false;
          aItems.forEach(function (it) {
            if (it && !it.site) {
              it.site = sSupplyingSite;
              bChanged = true;
            }
          });
          if (bChanged) {
            oSelectedOrderModel.setProperty("/items", aItems);
          }
        }
      }
      this.getView().getModel("ui").setProperty("/isEditMode", true);
      if (!this._bDeliveryMethodsLoaded) {
        this._loadDeliveryMethodSet();
      } else {
        this._renderDeliveryMethodAccordion();
      }
      this._loadShipToOptions();
      MessageToast.show(this.getText("orderEditModeEnabledToast"));
    },

    onCancelEdit: function () {
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (oSelectedOrderModel && this._oEditSnapshot) {
        oSelectedOrderModel.setData(JSON.parse(JSON.stringify(this._oEditSnapshot)));
      }
      this._syncUiEditFlags(oSelectedOrderModel ? oSelectedOrderModel.getData() : null);
      this.getView().getModel("ui").setProperty("/isEditMode", false);
      this._renderDeliveryMethodAccordion();
      MessageToast.show(this.getText("editCancelledToast"));
    },

    _buildSalesOrderUpdatePayload: function (oOrder) {
      var oRaw = this._oRawSalesOrder || {};
      var sSalesOrderNo = String((oOrder && oOrder.salesOrderNo) || oRaw.SalesOrderNumber || "").trim();
      var aItems = (oOrder && Array.isArray(oOrder.items)) ? oOrder.items : [];
      var oPricing = (oOrder && oOrder.pricing) ? oOrder.pricing : {};

      var sSalesOrgRaw = String(oRaw.SalesOrganization || "").trim();
      if (!sSalesOrgRaw && oOrder && oOrder.salesOrg) {
        sSalesOrgRaw = String(oOrder.salesOrg).split(" ")[0].trim();
      }

      var fVat = parseFloat(oPricing.vat !== undefined ? oPricing.vat : (oRaw.Tax || 0));
      var fFreight = parseFloat(oPricing.deliveryFee !== undefined ? oPricing.deliveryFee : (oRaw.Freight || 0));
      var fTotal = parseFloat(oOrder && oOrder.totalAmount !== undefined ? oOrder.totalAmount : (oPricing.total !== undefined ? oPricing.total : (oRaw.GrandTotal || oRaw.TotalAmount || 0)));
      if (isNaN(fVat)) fVat = 0;
      if (isNaN(fFreight)) fFreight = 0;
      if (isNaN(fTotal)) fTotal = 0;

      var sRequestedDateYyyyMmDd = this._toODataYyyyMmDd(oOrder && oOrder.requestedDeliveryDate, oRaw.RequestedDate);
      var sCurrency = String((oOrder && oOrder.currency) || oRaw.Currency || "ZAR").slice(0, 5);
      var sItemCurrency = sCurrency.slice(0, 3);
      var that = this;

      var aRawItemsList = (oRaw && oRaw.OrderItemSet && Array.isArray(oRaw.OrderItemSet.results))
        ? oRaw.OrderItemSet.results
        : ((oRaw && Array.isArray(oRaw.OrderItemSet)) ? oRaw.OrderItemSet : []);
      var sFallbackSite = (oOrder && oOrder.supplyingSite && String(oOrder.supplyingSite).trim().length <= 4)
        ? String(oOrder.supplyingSite).trim()
        : String((oRaw && oRaw.SupplyingSite) || "").trim().slice(0, 4);

      var aODataOrderItems = aItems.map(function (item, idx) {
        var sItemNo = String(item.rawItemNumber || item.item || ((idx + 1) * 10)).trim();
        while (sItemNo.length < 6) {
          sItemNo = "0" + sItemNo;
        }
        var oRawMatch = aRawItemsList.find(function (rawIt) {
          var sRawNo = String((rawIt && rawIt.ItemNumber) || "").trim();
          while (sRawNo.length < 6 && sRawNo.length > 0) {
            sRawNo = "0" + sRawNo;
          }
          return sRawNo === sItemNo;
        }) || aRawItemsList[idx] || {};
        var nQty = Number(item.qty || 1);
        var nNetPrice = Number(item.netPrice || 0);
        var nNetValue = Number(item.netValue !== undefined ? item.netValue : (nQty * nNetPrice));
        var nAvailQty = Number(item.availableQty !== undefined ? item.availableQty : nQty);

        var sItemSite = item._siteEdited
          ? String(item.site || "").trim().slice(0, 4)
          : String(item.site || item.Site || oRawMatch.Site || oRawMatch.Plant || sFallbackSite || "").trim().slice(0, 4);
        var sItemCat = String(item.itemCat || item.pstyv || item.Pstyv || oRawMatch.Pstyv || oRawMatch.ItemCategory || oRawMatch.ItemCat || "").trim().slice(0, 4);
        var sSalesPer = String(item.salesPersonId || item.salesper || item.Salesper || oRawMatch.Salesper || "").trim();
        var sAbgru = String(item.rejReason || item.abgru || item.Abgru || "").trim().slice(0, 2);

        var oItemPayload = {
          ItemNumber: sItemNo.slice(0, 6),
          SalesOrderNumber: sSalesOrderNo.slice(0, 10),
          Product: String(item.articleId || "").slice(0, 18),
          MaterialNumber: String(item.articleId || "").slice(0, 18),
          ProductName: String(item.description || item.name || ""),
          Quantity: (isNaN(nQty) ? 1 : nQty).toFixed(3),
          UnitofMeasure: String(item.um || "EA").slice(0, 3),
          NetAmount: (isNaN(nNetValue) ? 0 : nNetValue).toFixed(3),
          RequestedDeliveryDate: that._toODataYyyyMmDd(item.requestedDeliveryDate, sRequestedDateYyyyMmDd),
          EstimatedDeliveryDate: that._toODataYyyyMmDd(item.estimatedDeliveryDate, sRequestedDateYyyyMmDd),
          AvailableQuantity: (isNaN(nAvailQty) ? 1 : nAvailQty).toFixed(3),
          FinalPrice: (isNaN(nNetPrice) ? 0 : nNetPrice).toFixed(3),
          Currency: String(item.currency || sItemCurrency || "ZAR").slice(0, 3),
          UnitofMeasureTxt: String(item.unitofMeasureTxt || item.um || "EA").slice(0, 10),
          Abgru: sAbgru,
          Site: sItemSite,
          Pstyv: sItemCat,
          Salesper: sSalesPer,
          Priceoverride: (String(item.priceOverride || oRawMatch.Priceoverride || "").trim().toUpperCase() === "Y") ? "Y" : ""
        };

        if (item.quantityStatusCode) {
          oItemPayload.QuantityStatusCode = String(item.quantityStatusCode).slice(0, 1);
        }
        if (item.deliveryStatusCode) {
          oItemPayload.DeliveryStatusCode = String(item.deliveryStatusCode).slice(0, 1);
        }
        if (typeof item.imageFlag === "boolean") {
          oItemPayload.ImageFlag = item.imageFlag;
        }

        return oItemPayload;
      });

      return {
        Indicator: "U",
        Payee: String(oRaw.Payee || (oOrder && oOrder.customerBp) || "").slice(0, 10),
        SalesOrderSimulation: false,
        SalesOrderNumber: sSalesOrderNo.slice(0, 10),
        SalesOrdType: String((oOrder && oOrder.orderType) || oRaw.SalesOrdType || "").slice(0, 4),
        CustomerID: String((oOrder && oOrder.customerBp) || oRaw.CustomerID || "").slice(0, 10),
        CustomerName: String((oOrder && oOrder.customerName) || oRaw.CustomerName || "").slice(0, 35),
        PO: String((oOrder && oOrder.poNumber !== undefined) ? oOrder.poNumber : (oRaw.PO || "")).slice(0, 35),
        PromotionCode: String(oRaw.PromotionCode || ""),
        TotalAmount: fTotal.toFixed(3),
        OrderDate: this._toODataYyyyMmDd(oOrder && oOrder.orderDate, oRaw.OrderDate),
        RequestedDate: sRequestedDateYyyyMmDd,
        PaymentTerms: String((oOrder && oOrder.paymentTerms !== undefined) ? oOrder.paymentTerms : (oRaw.PaymentTerms || "")).slice(0, 3),
        SingleShipment: typeof oRaw.SingleShipment === "boolean" ? oRaw.SingleShipment : true,
        SalesOrganization: sSalesOrgRaw.slice(0, 4),
        DistributionChannel: String(oRaw.DistributionChannel || "").slice(0, 2),
        Division: String(oRaw.Division || "").slice(0, 2),
        OrderItemCount: aODataOrderItems.length,
        ShipToContact: String((oOrder && oOrder.delivery && oOrder.delivery.shipToPartnerName) || oRaw.ShipToContact || (oOrder && oOrder.customerName) || ""),
        ShipToAddressLine1: String((oOrder && oOrder.delivery && oOrder.delivery.shipToAddressParts && oOrder.delivery.shipToAddressParts.street) || oRaw.ShipToAddressLine1 || "").slice(0, 35),
        ShipToAddressLine2: String((oOrder && oOrder.delivery && oOrder.delivery.shipToAddressParts && oOrder.delivery.shipToAddressParts.suburb) || oRaw.ShipToAddressLine2 || "").slice(0, 35),
        ShipToCity: String((oOrder && oOrder.delivery && oOrder.delivery.shipToAddressParts && oOrder.delivery.shipToAddressParts.city) || oRaw.ShipToCity || "").slice(0, 35),
        ShipToCountry: String((oOrder && oOrder.delivery && oOrder.delivery.shipToAddressParts && oOrder.delivery.shipToAddressParts.country) || oRaw.ShipToCountry || "ZA").slice(0, 3),
        ShipToRegion: String((oOrder && oOrder.delivery && oOrder.delivery.shipToAddressParts && oOrder.delivery.shipToAddressParts.region) || oRaw.ShipToRegion || "").slice(0, 3),
        ShipToPostalCode: String((oOrder && oOrder.delivery && oOrder.delivery.shipToAddressParts && oOrder.delivery.shipToAddressParts.postalCode) || oRaw.ShipToPostalCode || "").slice(0, 10),
        ShippingIncoTerms: String((oOrder && oOrder.incoterms !== undefined) ? oOrder.incoterms : (oRaw.ShippingIncoTerms || "")),
        ShippingCarrier: String((oOrder && oOrder.carrier !== undefined) ? oOrder.carrier : (oRaw.ShippingCarrier || "")),
        Status: String(oRaw.Status || ""),
        Currency: sCurrency,
        ShipToPartnerID: String((oOrder && ((oOrder.delivery && oOrder.delivery.shipTo) || oOrder.shipToParty)) || oRaw.ShipToPartnerID || (oOrder && oOrder.customerBp) || "").slice(0, 10),
        ShipToPartnerName: String((oOrder && oOrder.delivery && oOrder.delivery.shipToPartnerName) || oRaw.ShipToPartnerName || (oOrder && oOrder.customerName) || "").slice(0, 35),
        ShipmentInstruction: String((oOrder && oOrder.shippingInstructions !== undefined) ? oOrder.shippingInstructions : (oRaw.ShipmentInstruction || "")).slice(0, 132),
        NotesToReceiver: String((oOrder && oOrder.notesToReceiver !== undefined) ? oOrder.notesToReceiver : (oRaw.NotesToReceiver || "")).slice(0, 132),
        Tax: fVat.toFixed(3),
        Freight: fFreight.toFixed(3),
        GrandTotal: fTotal.toFixed(3),
        SODESP: (function () {
          var sRawDel = String((oOrder && oOrder.deliveryMethod !== undefined) ? oOrder.deliveryMethod : (oRaw.Vsbed !== undefined ? oRaw.Vsbed : (oRaw.VSBED !== undefined ? oRaw.VSBED : (oRaw.SODESP || "")))).trim();
          var sDelKey = sRawDel.indexOf(" - ") !== -1 ? sRawDel.split(" - ")[0].trim() : sRawDel;
          var mToVsbed = { "CND": "01", "CNC": "02", "CNP": "03" };
          sDelKey = mToVsbed[sDelKey.toUpperCase()] || sDelKey;
          return sDelKey.slice(0, 20);
        })(),
        Vsbed: (function () {
          var sRawDel = String((oOrder && oOrder.deliveryMethod !== undefined) ? oOrder.deliveryMethod : (oRaw.Vsbed !== undefined ? oRaw.Vsbed : (oRaw.VSBED !== undefined ? oRaw.VSBED : (oRaw.SODESP || "")))).trim();
          var sDelKey = sRawDel.indexOf(" - ") !== -1 ? sRawDel.split(" - ")[0].trim() : sRawDel;
          var mToVsbed = { "CND": "01", "CNC": "02", "CNP": "03" };
          sDelKey = mToVsbed[sDelKey.toUpperCase()] || sDelKey;
          return sDelKey.slice(0, 10);
        })(),
        Lifsk: String((oRaw && (oRaw.Lifsk !== undefined ? oRaw.Lifsk : (oRaw.lifsk !== undefined ? oRaw.lifsk : oRaw.LIFSK))) || (oOrder && oOrder.deliveryBlock) || "").trim(),
        Vtext: String((oRaw && (oRaw.Vtext !== undefined ? oRaw.Vtext : (oRaw.vtext !== undefined ? oRaw.vtext : oRaw.VTEXT))) || (oOrder && oOrder.deliveryBlockText) || "").trim(),
        OrderItemSet: aODataOrderItems
      };
    },

    onSaveEdit: function () {
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      var oOrder = oSelectedOrderModel ? oSelectedOrderModel.getData() : null;
      var sSalesOrderNo = String((oOrder && oOrder.salesOrderNo) || "").trim();

      if (!sSalesOrderNo) {
        return;
      }

      var bZeroReqDown = this._isRequestedDownpaymentZero(oOrder && oOrder.financial && oOrder.financial.requestedDownpayment);
      if (!bZeroReqDown && oOrder && oOrder.deliveryMethodKey === "CND" && oOrder.delivery && oOrder.delivery.deliveryAddressUpdatePending) {
        MessageBox.warning(
          this.getText(
            (oOrder.delivery.deliveryAddress && oOrder.delivery.deliveryAddress.status === "NEW")
              ? "newDeliveryAddressNotice"
              : "modifiedDeliveryAddressNotice"
          ),
          { title: this.getText("validationErrorTitle") }
        );
        return;
      }

      if (!bZeroReqDown) {
        var aItemsCheck = (oOrder && Array.isArray(oOrder.items)) ? oOrder.items : [];
        var aSnapshotItems = (this._oEditSnapshot && Array.isArray(this._oEditSnapshot.items)) ? this._oEditSnapshot.items : [];
        var bInvalidSalesPerson = false;
        for (var spIdx = 0; spIdx < aItemsCheck.length; spIdx++) {
          var oRow = aItemsCheck[spIdx];
          var sSpId = String((oRow && oRow.salesPersonId) || "").trim();
          var oSnapRow = aSnapshotItems.find(function (sItem) {
            return String((sItem && (sItem.rawItemNumber || sItem.item)) || "") === String((oRow && (oRow.rawItemNumber || oRow.item)) || "");
          }) || aSnapshotItems[spIdx];
          var bSpChanged = !oSnapRow || String(oSnapRow.salesPersonId || "").trim() !== sSpId;
          if (sSpId && !/^\d{1,6}$/.test(sSpId)) {
            oRow.salesPersonIdError = this.getText("salesPersonIdNumericError");
            bInvalidSalesPerson = true;
          } else if (oRow && oRow.isNewItem && !sSpId) {
            oRow.salesPersonIdError = this.getText("salesPersonIdRequiredError");
            bInvalidSalesPerson = true;
          } else if (sSpId && (oRow.isNewItem || bSpChanged)) {
            var sSpLookupErr = this._validateSalesPersonIdValue(sSpId, false);
            if (sSpLookupErr) {
              oRow.salesPersonIdError = sSpLookupErr;
              bInvalidSalesPerson = true;
            } else {
              oRow.salesPersonIdError = "";
            }
          } else if (oRow && oRow.salesPersonIdError) {
            bInvalidSalesPerson = true;
          }
        }
        if (bInvalidSalesPerson) {
          oSelectedOrderModel.setProperty("/items", aItemsCheck);
          MessageBox.error(this.getText("salesPersonIdValidationSummary"), {
            title: this.getText("validationErrorTitle")
          });
          return;
        }
      }

      var oManageModel = this._getSalesOrderManageODataModel();
      var oUpdatePayload = this._buildSalesOrderUpdatePayload(oOrder);
      var oPage = this.byId("salesOrderDetailPage");
      var oUiModel = this.getView().getModel("ui");
      var that = this;

      if (oPage) {
        oPage.setBusyIndicatorDelay(0);
        oPage.setBusy(true);
      }

      oManageModel.create("/SalesOrders", oUpdatePayload, {
        success: function (oData) {
          if (oPage) {
            oPage.setBusy(false);
          }
          var sMsgType = String((oData && (oData.Messagetype || oData.messagetype || oData.MessageType)) || "").trim().toUpperCase();
          if (sMsgType === "E") {
            var sMsgText = String((oData && (oData.Messagetext || oData.messagetext || oData.MessageText)) || "").trim()
              || that.getText("salesOrderUpdateGenericError");
            MessageBox.error(sMsgText, {
              title: that.getText("salesOrderUpdateErrorTitle")
            });
            return;
          }
          if (oUiModel) {
            oUiModel.setProperty("/isEditMode", false);
          }

          if (oData && (oData.SalesOrderNumber || oData.CustomerID !== undefined)) {
            that._oRawSalesOrder = oData;
            var aCurrentItems = (oOrder && Array.isArray(oOrder.items)) ? oOrder.items : [];
            var aCurrentAttachments = (oOrder && Array.isArray(oOrder.attachments)) ? oOrder.attachments : [];
            var oMapped = that._mapODataSalesOrderDetail(oData, sSalesOrderNo);
            if ((!oMapped.items || oMapped.items.length === 0) && aCurrentItems.length > 0) {
              oMapped.items = aCurrentItems;
            } else if (oMapped.items && oMapped.items.length > 0 && aCurrentItems.length > 0) {
              oMapped.items = oMapped.items.map(function (mItem, idx) {
                var oPrev = aCurrentItems.find(function (cItem) {
                  return String(cItem.rawItemNumber || cItem.item) === String(mItem.rawItemNumber || mItem.item);
                }) || aCurrentItems[idx];
                if (oPrev) {
                  if (!mItem.site && oPrev.site) mItem.site = oPrev.site;
                  if (!mItem.itemCat && oPrev.itemCat) mItem.itemCat = oPrev.itemCat;
                  if (!mItem.salesPersonId && oPrev.salesPersonId) mItem.salesPersonId = oPrev.salesPersonId;
                  if (!mItem.rejReason && oPrev.rejReason) mItem.rejReason = oPrev.rejReason;
                  if (!mItem.rejReasonText && oPrev.rejReasonText && mItem.rejReason === oPrev.rejReason) {
                    mItem.rejReasonText = oPrev.rejReasonText;
                  }
                }
                return mItem;
              });
            }
            if ((!oMapped.attachments || oMapped.attachments.length === 0) && aCurrentAttachments.length > 0) {
              oMapped.attachments = aCurrentAttachments;
            }
            if (oOrder && oOrder.customerBp && !oMapped.customerBp) {
              oMapped.customerBp = oOrder.customerBp;
            }
            if (oOrder && oOrder.customerIdNumber && !oMapped.customerIdNumber) {
              oMapped.customerIdNumber = oOrder.customerIdNumber;
            }
            if (oOrder && oOrder.customerMobile && !oMapped.customerMobile) {
              oMapped.customerMobile = oOrder.customerMobile;
            }
            if (oOrder && oOrder.customerEmail && !oMapped.customerEmail) {
              oMapped.customerEmail = oOrder.customerEmail;
            }
            if (oOrder && oOrder.supplyingSite && !oMapped.supplyingSite) {
              oMapped.supplyingSite = oOrder.supplyingSite;
            }
            if (oOrder && oOrder.posTransaction && !oMapped.posTransaction) {
              oMapped.posTransaction = oOrder.posTransaction;
            }
            if (oOrder && oOrder.tvLicenseType && !oMapped.tvLicenseType) {
              var sPrevTv = String(oOrder.tvLicenseType || "").trim();
              oMapped.tvLicenseType = (sPrevTv === "00" || sPrevTv.indexOf("00 - ") === 0) ? "" : sPrevTv;
            }
            if (oOrder && oOrder.deliveryMethod && oOrder.deliveryMethod === oMapped.deliveryMethod &&
                oOrder.deliveryMethodDesc && !oMapped.deliveryMethodDesc) {
              oMapped.deliveryMethodDesc = oOrder.deliveryMethodDesc;
              oMapped.deliveryMethodTitle = oOrder.deliveryMethodDesc;
            }
            if (oOrder) {
              if (!oMapped.deliveryBlock && !oMapped.deliveryBlockText && (oOrder.deliveryBlock || oOrder.deliveryBlockText)) {
                oMapped.deliveryBlock = String(oOrder.deliveryBlock || "").trim();
                oMapped.deliveryBlockText = String(oOrder.deliveryBlockText || "").trim();
              } else if (oMapped.deliveryBlock && !oMapped.deliveryBlockText && oOrder.deliveryBlock === oMapped.deliveryBlock && oOrder.deliveryBlockText) {
                oMapped.deliveryBlockText = String(oOrder.deliveryBlockText).trim();
              }
              oMapped.deliveryBlockDisplay = that._formatDeliveryBlockDisplay(oMapped.deliveryBlock, oMapped.deliveryBlockText);
            }
            if (oOrder && oOrder.financial) {
              if ((oMapped.financial.requestedDownpayment === "" || oMapped.financial.requestedDownpayment === undefined) &&
                  oOrder.financial.requestedDownpayment !== "" && oOrder.financial.requestedDownpayment !== undefined) {
                oMapped.financial.requestedDownpayment = oOrder.financial.requestedDownpayment;
              }
              if ((oMapped.financial.receivedDownpayment === "" || oMapped.financial.receivedDownpayment === undefined) &&
                  oOrder.financial.receivedDownpayment !== "" && oOrder.financial.receivedDownpayment !== undefined) {
                oMapped.financial.receivedDownpayment = oOrder.financial.receivedDownpayment;
              }
            }
            oSelectedOrderModel.setData(oMapped);
            that._syncUiEditFlags(oMapped);
          } else {
            that._oRawSalesOrder = Object.assign({}, that._oRawSalesOrder || {}, oUpdatePayload);
            if (oOrder) {
              that._syncUiEditFlags(oOrder);
            }
          }

          that._oEditSnapshot = JSON.parse(JSON.stringify(oSelectedOrderModel.getData()));

          // Keep salesOrders component model in sync if present
          var oSalesOrdersModel = that.getOwnerComponent() && that.getOwnerComponent().getModel("salesOrders");
          if (oSalesOrdersModel) {
            var aOrders = oSalesOrdersModel.getProperty("/orders") || [];
            var iOrderIdx = aOrders.findIndex(function (ord) {
              return String(ord.salesOrderNo) === sSalesOrderNo;
            });
            if (iOrderIdx !== -1) {
              var oUpdatedOrder = oSelectedOrderModel.getData();
              var sListDelDisplay = (oUpdatedOrder.deliveryMethod && oUpdatedOrder.deliveryMethodDesc)
                ? (oUpdatedOrder.deliveryMethod + " - " + oUpdatedOrder.deliveryMethodDesc)
                : (oUpdatedOrder.deliveryMethod || "");
              aOrders[iOrderIdx] = Object.assign({}, aOrders[iOrderIdx], oUpdatedOrder, {
                deliveryMethodDisplay: sListDelDisplay
              });
              oSalesOrdersModel.setProperty("/orders", aOrders);
              oSalesOrdersModel.refresh(true);
            }
          }

          MessageToast.show(that.getText("salesOrderUpdatedSuccessToast", [sSalesOrderNo]));
        },
        error: function (oError) {
          if (oPage) {
            oPage.setBusy(false);
          }
          that._showBackendError(oError, that.getText("salesOrderUpdateErrorTitle"));
        }
      });
    },

    onCreateNewOrder: function () {
      this.getRouter().navTo("customerWizard");
    },

    _applyDeliveryMethodSelection: function (sVsbedKey, oMethod) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (!oUiModel || !oUiModel.getProperty("/isEditMode") || oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel) {
        return;
      }
      var sKey = String((oMethod && oMethod.methodKey) || sVsbedKey || "").trim();
      if (sKey.indexOf(" - ") !== -1) {
        sKey = sKey.split(" - ")[0].trim();
      }
      var sMethodKey = this._normalizeDeliveryMethodKey(sKey);
      var mVsbedMap = { "CND": "01", "CNC": "02", "CNP": "03" };
      var sNormalizedVsbed = (oMethod && oMethod.vsbed) ? oMethod.vsbed : (mVsbedMap[sMethodKey] || "01");
      var mDescs = {
        "01": this.getText("deliveryMethodCND"),
        "02": this.getText("vsbedCNCDisplay"),
        "03": this.getText("deliveryMethodCNP")
      };
      var sDesc = (oMethod && oMethod.title) ? oMethod.title : (mDescs[sNormalizedVsbed] || "");
      if (!oSelectedOrderModel.getProperty("/delivery")) {
        oSelectedOrderModel.setProperty(
          "/delivery",
          this._createDeliveryState(sNormalizedVsbed, null, oSelectedOrderModel.getProperty("/deliveryAddress"))
        );
      }
      oSelectedOrderModel.setProperty("/deliveryMethod", sNormalizedVsbed);
      oSelectedOrderModel.setProperty("/deliveryMethodKey", sMethodKey);
      oSelectedOrderModel.setProperty("/deliveryMethodDesc", sDesc);
      oSelectedOrderModel.setProperty("/deliveryMethodTitle", sDesc || sNormalizedVsbed);
      oSelectedOrderModel.setProperty("/deliveryType", sNormalizedVsbed);
      oSelectedOrderModel.setProperty("/delivery/methodKey", sMethodKey);
      oSelectedOrderModel.setProperty("/delivery/cndExpanded", sMethodKey === "CND");
      oSelectedOrderModel.setProperty("/delivery/cncExpanded", sMethodKey === "CNC");
      oSelectedOrderModel.setProperty("/delivery/cnpExpanded", sMethodKey === "CNP");

      if (sMethodKey === "CND") {
        var oDelAddr = oSelectedOrderModel.getProperty("/delivery/deliveryAddress");
        var sAddrStatus = String((oDelAddr && oDelAddr.status) || "").toUpperCase();
        var bUpdated = oSelectedOrderModel.getProperty("/delivery/deliveryAddressUpdated") === true;
        oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", !bUpdated && (sAddrStatus === "MODIFIED" || sAddrStatus === "NEW"));
        if (oDelAddr && oDelAddr.formatted) {
          oSelectedOrderModel.setProperty("/deliveryAddress", oDelAddr.formatted);
        }
        oSelectedOrderModel.checkUpdate(true);
        MessageToast.show(this.getText("deliveryMethodSelectedToast", [sDesc || this.getText("deliveryMethodCND")]));
      } else if (sMethodKey === "CNC") {
        oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", false);
        oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", "");
        var oStore = oSelectedOrderModel.getProperty("/delivery/collectionStore");
        if (oStore && oStore.storeName) {
          oSelectedOrderModel.setProperty("/deliveryAddress", oStore.storeName + (oStore.address ? (", " + oStore.address) : ""));
        }
        oSelectedOrderModel.checkUpdate(true);
        MessageToast.show(this.getText("deliveryMethodSelectedToast", [sDesc || this.getText("deliveryMethodCNC")]));
      } else {
        oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", false);
        oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", "");
        var oPoint = oSelectedOrderModel.getProperty("/delivery/pickupPoint");
        var sPointLabel = oPoint ? (oPoint.displayText || oPoint.BopisSite || oPoint.pointName || "") : "";
        if (sPointLabel) {
          oSelectedOrderModel.setProperty("/deliveryAddress", sPointLabel + (oPoint.location ? (", " + oPoint.location) : ""));
        }
        if (!this._bBopisLoaded) {
          this._loadBopisSet();
        }
        oSelectedOrderModel.checkUpdate(true);
        MessageToast.show(this.getText("deliveryMethodSelectedToast", [sDesc || this.getText("deliveryMethodCNP")]));
      }
    },

    onAfterRendering: function () {
      this._renderDeliveryMethodAccordion();
    },

    _attachDeliveryCardEvents: function () {
      this._renderDeliveryMethodAccordion();
    },

    _mapDeliveryMethodRecord: function (oRow, iIdx) {
      var sName = String(oRow.Name || oRow.name || oRow.NAME || "").trim();
      var sType = String(oRow.Type || oRow.type || oRow.TYPE || "").trim();
      var sNumb = String(oRow.Numb || oRow.numb || oRow.NUMB || "").trim();
      var sLow = String(oRow.Low || oRow.low || oRow.LOW || "").trim();
      var sHigh = String(oRow.High || oRow.high || oRow.HIGH || "").trim();

      var sCombined = (sLow + " " + sHigh + " " + sName).toLowerCase();
      var sLowUpper = sLow.toUpperCase();
      var sMethodKey = "";

      if (sLowUpper === "CND" || sLowUpper === "01" || /\bcnd\b/.test(sCombined)) {
        sMethodKey = "CND";
      } else if (sLowUpper === "CNC" || sLowUpper === "02" || /\bcnc\b/.test(sCombined)) {
        sMethodKey = "CNC";
      } else if (sLowUpper === "CNP" || sLowUpper === "03" || /\bcnp\b/.test(sCombined)) {
        sMethodKey = "CNP";
      } else if (/bopis|pick\s*up|pickup|locker/.test(sCombined)) {
        sMethodKey = "CNP";
      } else if (/click|collect/.test(sCombined)) {
        sMethodKey = "CNC";
      } else if (/delivery|working\s*day|courier|standard/.test(sCombined)) {
        sMethodKey = "CND";
      } else {
        sMethodKey = sLowUpper || sName.toUpperCase() || ("M" + (iIdx + 1));
      }

      var sVsbed = sMethodKey === "CND" ? "01" : (sMethodKey === "CNC" ? "02" : (sMethodKey === "CNP" ? "03" : (/^\d{2}$/.test(sLow) ? sLow : "01")));
      var sTitle = "";
      var sSubtitle = "";

      if (sLow && sHigh) {
        if (sLow.length <= 4 || /^(CND|CNC|CNP|\d{1,3})$/i.test(sLow)) {
          sTitle = sHigh;
          sSubtitle = sHigh;
        } else {
          sTitle = sLow;
          sSubtitle = sHigh;
        }
      } else if (sHigh) {
        sTitle = sHigh;
        sSubtitle = sHigh;
      } else if (sLow) {
        sTitle = sLow;
        sSubtitle = sLow;
      } else {
        sTitle = sName || sMethodKey;
        sSubtitle = sTitle;
      }

      var sIconDefault = "deliveryTruck";
      var sIconBlue = "deliveryTruckBlue";
      var sIconSize = "36px";
      if (sMethodKey === "CNC") {
        sIconDefault = "clickCollectStore";
        sIconBlue = "clickCollectStoreBlue";
        sIconSize = "34px";
      } else if (sMethodKey === "CNP") {
        sIconDefault = "googleMapsPin";
        sIconBlue = "googleMapsPinBlue";
        sIconSize = "34px";
      }

      var nSortOrder = (sNumb && !isNaN(Number(sNumb))) ? Number(sNumb) : (iIdx + 1);

      return {
        id: sName + "_" + (sNumb || String(iIdx + 1)) + "_" + sMethodKey,
        name: sName,
        type: sType,
        numb: sNumb,
        low: sLow,
        high: sHigh,
        methodKey: sMethodKey,
        vsbed: sVsbed,
        title: sTitle,
        subtitle: sSubtitle,
        tooltip: sTitle,
        iconDefault: sIconDefault,
        iconBlue: sIconBlue,
        iconSize: sIconSize,
        sortOrder: nSortOrder
      };
    },

    _loadDeliveryMethodSet: function (bForceRefresh) {
      if (this._oDeliveryMethodsLoadPromise && !bForceRefresh) {
        return this._oDeliveryMethodsLoadPromise;
      }

      var oODataModel = this._getSalesOrderManageODataModel();
      var that = this;

      this._oDeliveryMethodsLoadPromise = new Promise(function (resolve) {
        if (!oODataModel || typeof oODataModel.read !== "function") {
          that._bDeliveryMethodsLoaded = false;
          resolve([]);
          return;
        }
        oODataModel.read("/deliverymethodSet", {
          success: function (oData) {
            var aRaw = (oData && oData.results)
              ? oData.results
              : (Array.isArray(oData) ? oData : []);

            var aMethods = aRaw
              .filter(function (oRow) {
                var sSign = String(oRow.Sign || oRow.sign || "I").trim().toUpperCase();
                return sSign !== "E";
              })
              .map(function (oRow, iIdx) {
                return that._mapDeliveryMethodRecord(oRow, iIdx);
              })
              .filter(function (oMethod) {
                return !!oMethod.title;
              });

            aMethods.sort(function (a, b) {
              if (a.sortOrder !== b.sortOrder) {
                return a.sortOrder - b.sortOrder;
              }
              return a.title.localeCompare(b.title);
            });

            that._aDeliveryMethods = aMethods;
            that._bDeliveryMethodsLoaded = true;
            var oSelectedOrderModel = that.getView() && that.getView().getModel("selectedOrder");
            if (oSelectedOrderModel) {
              if (!oSelectedOrderModel.getProperty("/delivery")) {
                oSelectedOrderModel.setProperty("/delivery", that._createDeliveryState(
                  oSelectedOrderModel.getProperty("/deliveryMethod"),
                  null,
                  oSelectedOrderModel.getProperty("/deliveryAddress")
                ));
              }
              oSelectedOrderModel.setProperty("/delivery/deliveryMethods", aMethods);
            }
            that._renderDeliveryMethodAccordion();
            resolve(aMethods);
          },
          error: function (oError) {
            that._bDeliveryMethodsLoaded = false;
            that._oDeliveryMethodsLoadPromise = null;
            that._showBackendError(oError, that.getText("deliveryMethodLoadErrorTitle"));
            resolve([]);
          }
        });
      });

      return this._oDeliveryMethodsLoadPromise;
    },

    _renderDeliveryMethodAccordion: function () {
      var oAccordion = this.byId("detailDeliveryMethodsAccordionContainer");
      var oHolder = this.byId("detailDeliveryDetailPanelsHolder");
      var oSelectedOrderModel = this.getView() && this.getView().getModel("selectedOrder");
      if (!oAccordion || !oHolder || !oSelectedOrderModel) {
        return;
      }

      var that = this;
      var mPanels = {
        CND: this.byId("detailCndDeliveryDetailsPanel"),
        CNC: this.byId("detailCncStoreCollectionPanel"),
        CNP: this.byId("detailCnpPickupPointPanel")
      };

      // Move singleton detail panels back to the hidden holder before destroying card items
      Object.keys(mPanels).forEach(function (sKey) {
        var oPanel = mPanels[sKey];
        if (oPanel && oPanel.getParent() !== oHolder) {
          oHolder.addItem(oPanel);
        }
      });

      oAccordion.destroyItems();

      var aMethods = this._aDeliveryMethods || oSelectedOrderModel.getProperty("/delivery/deliveryMethods") || [];
      var mPlacedPanels = {};

      aMethods.forEach(function (oMethod) {
        var sMethodKey = String(oMethod.methodKey || "").toUpperCase();
        var oGroup = new VBox({ width: "100%" }).addStyleClass("deliveryOptionAccordionGroup");

        var fnSelect = function () {
          that._applyDeliveryMethodSelection(oMethod.vsbed || sMethodKey, oMethod);
        };

        var oCard = new VBox({
          tooltip: oMethod.tooltip || oMethod.title
        }).addStyleClass("deliveryHorizontalCard cursorPointer");

        oCard.addCustomData(new CustomData({
          key: "selected",
          writeToDom: true,
          value: {
            path: "selectedOrder>/deliveryMethodKey",
            formatter: function (sActive) {
              return String(sActive || "").toUpperCase() === sMethodKey ? "true" : "false";
            }
          }
        }));
        oCard.addCustomData(new CustomData({
          key: "vsbedKey",
          value: oMethod.vsbed || ""
        }));

        oCard.attachBrowserEvent("click", fnSelect);
        oCard.addEventDelegate({
          onAfterRendering: function () {
            var oDom = oCard.getDomRef();
            if (oDom) {
              oDom.setAttribute("role", "radio");
              oDom.setAttribute("tabindex", "0");
              oDom.setAttribute("aria-checked", String(oSelectedOrderModel.getProperty("/deliveryMethodKey") || "").toUpperCase() === sMethodKey ? "true" : "false");
              oDom.onclick = fnSelect;
              oDom.onkeydown = function (oEvt) {
                if (oEvt && (oEvt.key === "Enter" || oEvt.key === " ")) {
                  oEvt.preventDefault();
                  fnSelect();
                }
              };
            }
          }
        });

        var oCheckedIcon = new Icon({
          src: "sap-icon://sys-enter-2",
          size: "1.45rem",
          color: "#16a34a",
          visible: {
            path: "selectedOrder>/deliveryMethodKey",
            formatter: function (sActive) {
              return String(sActive || "").toUpperCase() === sMethodKey;
            }
          }
        }).addStyleClass("deliveryCheckedIcon");

        var oUncheckedRadio = new HBox({
          visible: {
            path: "selectedOrder>/deliveryMethodKey",
            formatter: function (sActive) {
              return String(sActive || "").toUpperCase() !== sMethodKey;
            }
          }
        }).addStyleClass("deliveryUncheckedRadio");

        var oRadioWrap = new HBox({
          alignItems: "Center",
          justifyContent: "Center",
          items: [oCheckedIcon, oUncheckedRadio]
        }).addStyleClass("deliveryRadioCircleWrap sapUiSmallMarginEnd");

        var oTextBox = new VBox({
          items: [
            new Text({ text: oMethod.title }).addStyleClass("deliveryCardTitle boldText"),
            new Text({ text: oMethod.subtitle }).addStyleClass("deliveryCardSubtitle")
          ]
        });

        var oLeftWrap = new HBox({
          alignItems: "Center",
          items: [oRadioWrap, oTextBox]
        }).addStyleClass("deliveryCardLeftWrap");

        var oIconImage = new Image({
          width: oMethod.iconSize || "34px",
          height: oMethod.iconSize || "34px",
          src: {
            parts: [
              { path: "selectedOrder>/deliveryMethodKey" },
              { path: "icons>/" + (oMethod.iconBlue || "deliveryTruckBlue") },
              { path: "icons>/" + (oMethod.iconDefault || "deliveryTruck") }
            ],
            formatter: function (sActive, sBlueSrc, sDefaultSrc) {
              return String(sActive || "").toUpperCase() === sMethodKey ? (sBlueSrc || sDefaultSrc) : sDefaultSrc;
            }
          }
        }).addStyleClass("deliveryMethodSvgIcon");

        var oRightIconBox = new HBox({
          alignItems: "Center",
          justifyContent: "Center",
          items: [oIconImage]
        }).addStyleClass("deliveryCardRightIconBox");

        var oCardRow = new HBox({
          alignItems: "Center",
          justifyContent: "SpaceBetween",
          width: "100%",
          items: [oLeftWrap, oRightIconBox]
        });

        oCard.addItem(oCardRow);
        oGroup.addItem(oCard);

        var oPanel = mPanels[sMethodKey];
        if (oPanel && !mPlacedPanels[sMethodKey]) {
          mPlacedPanels[sMethodKey] = true;
          oGroup.addItem(oPanel);
        }

        oAccordion.addItem(oGroup);
      });
    },

    onDeliveryMethodSelectChange: function (oEvent) {
      var oItem = oEvent && oEvent.getParameter("selectedItem");
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      var sRawKey = oItem ? oItem.getKey() : (oSelectedOrderModel && oSelectedOrderModel.getProperty("/deliveryMethod"));
      this._applyDeliveryMethodSelection(sRawKey);
    },

    onSelectDeliveryCND: function (oMethod) {
      this._applyDeliveryMethodSelection("01", oMethod && oMethod.methodKey ? oMethod : null);
    },

    onSelectClickAndCollectCNC: function (oMethod) {
      this._applyDeliveryMethodSelection("02", oMethod && oMethod.methodKey ? oMethod : null);
    },

    onSelectBopisCNP: function (oMethod) {
      this._applyDeliveryMethodSelection("03", oMethod && oMethod.methodKey ? oMethod : null);
      if (!this._bBopisLoaded) {
        this._loadBopisSet();
      }
    },

    _getOaaSourcingODataModel: function () {
      var oModel = (this.getView() && this.getView().getModel("ZOAA_SOURCING_WRAPPER_SRV")) ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZOAA_SOURCING_WRAPPER_SRV")) ||
                   sap.ui.getCore().getModel("ZOAA_SOURCING_WRAPPER_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZOAA_SOURCING_WRAPPER_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        if (this.getView()) {
          this.getView().setModel(oModel, "ZOAA_SOURCING_WRAPPER_SRV");
        }
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZOAA_SOURCING_WRAPPER_SRV");
        }
      }
      return oModel;
    },

    _loadBopisSet: function (bForceRefresh) {
      if (this._oBopisLoadPromise && !bForceRefresh) {
        return this._oBopisLoadPromise;
      }

      var oOaaModel = this._getOaaSourcingODataModel();
      var that = this;

      this._oBopisLoadPromise = new Promise(function (resolve) {
        if (!oOaaModel || typeof oOaaModel.read !== "function") {
          that._bBopisLoaded = false;
          resolve([]);
          return;
        }
        oOaaModel.read("/bopisSet", {
          success: function (oData) {
            var aRaw = (oData && oData.results)
              ? oData.results
              : (Array.isArray(oData) ? oData : []);

            var aPoints = aRaw.map(function (oRow) {
              var sBopisSite = String(oRow.BopisSite || oRow.bopisSite || oRow.BOPISSITE || "").trim();
              var sStore = String(oRow.Store || oRow.store || oRow.STORE || "").trim();
              var sSalesOrg = String(oRow.SalesOrg || oRow.salesOrg || oRow.SALESORG || "").trim();
              var vPriority = (oRow.Priority !== undefined && oRow.Priority !== null)
                ? oRow.Priority
                : ((oRow.priority !== undefined && oRow.priority !== null)
                  ? oRow.priority
                  : ((oRow.PRIORITY !== undefined && oRow.PRIORITY !== null) ? oRow.PRIORITY : ""));
              var nPriority = (vPriority !== "" && !isNaN(Number(vPriority))) ? Number(vPriority) : 999;
              var sDisplayText = sStore ? (sBopisSite + " - " + sStore) : sBopisSite;

              return {
                pointId: sBopisSite,
                pointName: sBopisSite,
                BopisSite: sBopisSite,
                Store: sStore,
                displayText: sDisplayText,
                SalesOrg: sSalesOrg,
                Priority: vPriority !== "" ? String(vPriority) : "",
                priorityNum: nPriority,
                location: sStore ? (that.getText("bopisStorePrefix") + ": " + sStore) : "",
                distance: [
                  sSalesOrg ? (that.getText("bopisSalesOrgPrefix") + ": " + sSalesOrg) : "",
                  vPriority !== "" ? (that.getText("bopisPriorityPrefix") + ": " + vPriority) : ""
                ].filter(Boolean).join(" · ")
              };
            }).filter(function (oPt) {
              return !!oPt.BopisSite;
            });

            aPoints.sort(function (a, b) {
              if (a.priorityNum !== b.priorityNum) {
                return a.priorityNum - b.priorityNum;
              }
              return a.BopisSite.localeCompare(b.BopisSite);
            });

            that._bBopisLoaded = true;
            var oSelectedOrderModel = that.getView() && that.getView().getModel("selectedOrder");
            if (oSelectedOrderModel) {
              oSelectedOrderModel.setProperty("/delivery/pickupPoints", aPoints);
              var sCurrentId = String(
                oSelectedOrderModel.getProperty("/delivery/pickupPoint/BopisSite") ||
                oSelectedOrderModel.getProperty("/delivery/pickupPoint/pointId") ||
                ""
              ).trim();
              var oMatched = sCurrentId ? aPoints.find(function (p) {
                return p.BopisSite === sCurrentId || p.pointId === sCurrentId;
              }) : null;
              if (!oMatched && aPoints.length > 0) {
                oMatched = aPoints[0];
              }
              if (oMatched) {
                oSelectedOrderModel.setProperty("/delivery/pickupPoint", Object.assign({}, oMatched));
              }
            }
            resolve(aPoints);
          },
          error: function (oError) {
            that._bBopisLoaded = false;
            that._oBopisLoadPromise = null;
            that._showBackendError(oError, that.getText("bopisLoadErrorTitle"));
            resolve([]);
          }
        });
      });

      return this._oBopisLoadPromise;
    },

    onCollectionStoreChange: function (oEvent) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (oUiModel && oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      var oItem = oEvent && oEvent.getParameter("selectedItem");
      if (!oItem) {
        return;
      }
      var sKey = oItem.getKey();
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      var aStores = (oSelectedOrderModel && oSelectedOrderModel.getProperty("/delivery/collectionStores")) || [];
      var oStore = aStores.find(function (s) {
        return s.storeId === sKey;
      });
      if (oStore && oSelectedOrderModel) {
        oSelectedOrderModel.setProperty("/delivery/collectionStore", Object.assign({}, oStore));
        oSelectedOrderModel.setProperty("/deliveryAddress", oStore.storeName + (oStore.address ? (", " + oStore.address) : ""));
        MessageToast.show(this.getText("storeSelectedToast", [oStore.storeName]));
      }
    },

    onPickupPointChange: function (oEvent) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (oUiModel && oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      var oItem = oEvent && oEvent.getParameter("selectedItem");
      if (!oItem) {
        return;
      }
      var sKey = oItem.getKey();
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      var aPoints = (oSelectedOrderModel && oSelectedOrderModel.getProperty("/delivery/pickupPoints")) || [];
      var oPoint = aPoints.find(function (p) {
        return p.BopisSite === sKey || p.pointId === sKey;
      });
      if (oPoint && oSelectedOrderModel) {
        var sLabel = oPoint.displayText || oPoint.BopisSite || oPoint.pointName || "";
        oSelectedOrderModel.setProperty("/delivery/pickupPoint", Object.assign({}, oPoint));
        oSelectedOrderModel.setProperty("/deliveryAddress", sLabel + (oPoint.location ? (", " + oPoint.location) : ""));
        MessageToast.show(this.getText("pickupPointSelectedToast", [sLabel]));
      }
    },

    _extractPartnerAddressFields: function (oRecord) {
      if (!oRecord) {
        return {
          street: "",
          city: "",
          state: "",
          regionCode: "",
          postalCode: "",
          country: "",
          countryCode: "ZA",
          phone: ""
        };
      }
      var sCountryName = String(
        oRecord.landx || oRecord.Landx || oRecord.LANDX ||
        oRecord.country || oRecord.Country || ""
      ).trim();
      var sCountryCodeRaw = String(
        oRecord.land1 || oRecord.LAND1 || oRecord.Land1 ||
        oRecord.vkorg || oRecord.VKORG || oRecord.Vkorg || "ZA"
      ).trim();
      var sCountryCode = (sCountryCodeRaw.toUpperCase() === "SOUTH AFRICA") ? "ZA" : (sCountryCodeRaw.slice(0, 3) || "ZA");
      var sRegionCode = String(
        oRecord.regio || oRecord.REGIO || oRecord.Regio ||
        oRecord.state || oRecord.State || oRecord.region || oRecord.Region ||
        oRecord.bezei || oRecord.Bezei || oRecord.BEZEI || ""
      ).trim();
      var sRegionText = String(
        oRecord.bezei || oRecord.Bezei || oRecord.BEZEI ||
        oRecord.regio || oRecord.REGIO || oRecord.Regio ||
        oRecord.state || oRecord.State || oRecord.region || oRecord.Region || ""
      ).trim();

      return {
        street: String(
          oRecord.stras || oRecord.STRAS || oRecord.Stras ||
          oRecord.street || oRecord.Street || oRecord.address || oRecord.Address || ""
        ).trim(),
        city: String(
          oRecord.ort01 || oRecord.ORT01 || oRecord.Ort01 ||
          oRecord.city || oRecord.City || ""
        ).trim(),
        state: sRegionText,
        regionCode: sRegionCode,
        postalCode: String(
          oRecord.PSTLZ || oRecord.pstlz || oRecord.Pstlz ||
          oRecord.postalCode || oRecord.PostalCode || ""
        ).trim(),
        country: sCountryName || sCountryCode,
        countryCode: sCountryCode,
        phone: String(
          oRecord.TELF1 || oRecord.telf1 || oRecord.Telf1 ||
          oRecord.phone || oRecord.Phone || ""
        ).trim()
      };
    },

    _applySelectedShipToRecord: function (oRecord, bSyncDeliveryAddress) {
      var oSelectedOrderModel = this.getView() && this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel || !oRecord) {
        return;
      }
      var sKey = String(oRecord.kunnr || oRecord.KUNNR || "").trim();
      var sText = String(oRecord.name1 || oRecord.NAME1 || sKey).trim();
      var sDisplayName = (sKey && sText && sText.indexOf(sKey) !== 0) ? (sKey + " - " + sText) : (sText || sKey);
      var oAddr = this._extractPartnerAddressFields(oRecord);

      oSelectedOrderModel.setProperty("/delivery/shipTo", sKey);
      oSelectedOrderModel.setProperty("/delivery/shipToName", sDisplayName);
      oSelectedOrderModel.setProperty("/delivery/shipToPartnerName", sText);
      oSelectedOrderModel.setProperty("/delivery/shipToAddress", oAddr);
      oSelectedOrderModel.setProperty("/shipToParty", sKey);
      oSelectedOrderModel.setProperty("/delivery/deliveryPartner", sKey || null);

      if (bSyncDeliveryAddress) {
        var sFormatted = [oAddr.street, oAddr.city, oAddr.state, oAddr.postalCode].filter(Boolean).join(", ");
        var oAddrObj = {
          street: oAddr.street || "",
          streetNumber: "",
          streetName: oAddr.street || "",
          suburb: "",
          city: oAddr.city || "",
          postalCode: oAddr.postalCode || "",
          region: oAddr.state || "",
          province: oAddr.state || "",
          country: oAddr.country || "ZA",
          formatted: sFormatted,
          status: "EXISTING",
          statusState: "Success",
          deliveryPartner: sKey || null,
          validated: !!sFormatted
        };
        oSelectedOrderModel.setProperty("/delivery/deliveryAddress", oAddrObj);
        oSelectedOrderModel.setProperty("/delivery/shipToAddressParts", {
          street: oAddr.street || "",
          suburb: "",
          city: oAddr.city || "",
          region: (oAddr.regionCode || oAddr.state || "").slice(0, 3),
          postalCode: oAddr.postalCode || "",
          country: oAddr.countryCode || "ZA"
        });
        oSelectedOrderModel.setProperty("/deliveryAddress", sFormatted);
      }
    },

    _loadShipToOptions: function (sOverrideKunnr) {
      var oSelectedOrderModel = this.getView() && this.getView().getModel("selectedOrder");
      var oManageModel = this._getSalesOrderManageODataModel();
      if (!oSelectedOrderModel || !oManageModel) {
        return;
      }
      var oOrder = oSelectedOrderModel.getData() || {};
      var sKunnr = String(
        sOverrideKunnr !== undefined
          ? (sOverrideKunnr || "")
          : (oOrder.customerBp || oOrder.shipToParty || "")
      ).trim();
      if (!sKunnr) {
        return;
      }

      var fnQuote = function (sVal) {
        return "'" + String(sVal).replace(/'/g, "''") + "'";
      };
      var aFilterExprs = [
        "kunnr eq " + fnQuote(sKunnr),
        "parvw eq 'SH'"
      ];
      var that = this;
      oManageModel.read("/shiptoSet", {
        urlParameters: { "$filter": aFilterExprs.join(" and ") },
        success: function (oData) {
          var aResults = (oData && oData.results) ? oData.results : [];
          var aMapped = aResults.map(function (oRec) {
            var sRecKunnr = String(oRec.kunnr || oRec.KUNNR || "").trim();
            var sRecName = String(oRec.name1 || oRec.NAME1 || sRecKunnr || "").trim();
            var sDisplayText = (sRecKunnr && sRecName && sRecName.indexOf(sRecKunnr) !== 0)
              ? (sRecKunnr + " - " + sRecName)
              : (sRecName || sRecKunnr);
            return Object.assign({}, oRec, {
              kunnr: sRecKunnr,
              name1: sRecName,
              displayText: sDisplayText
            });
          });

          var sCurrShip = String(
            sOverrideKunnr ||
            oSelectedOrderModel.getProperty("/delivery/shipTo") ||
            oSelectedOrderModel.getProperty("/shipToParty") ||
            oSelectedOrderModel.getProperty("/customerBp") ||
            ""
          ).trim();

          if (sCurrShip && !aMapped.some(function (r) { return r.kunnr === sCurrShip; })) {
            var oDelAddr = oSelectedOrderModel.getProperty("/delivery/deliveryAddress") || {};
            var sCurrName = String(
              (sOverrideKunnr ? oSelectedOrderModel.getProperty("/delivery/deliveryAddressCustomerName") : "") ||
              oSelectedOrderModel.getProperty("/delivery/shipToPartnerName") ||
              oSelectedOrderModel.getProperty("/customerName") ||
              sCurrShip
            ).trim();
            var sCurrDisplay = (sCurrShip && sCurrName && sCurrName.indexOf(sCurrShip) !== 0)
              ? (sCurrShip + " - " + sCurrName)
              : (sCurrName || sCurrShip);
            aMapped.unshift({
              kunnr: sCurrShip,
              name1: sCurrName,
              displayText: sCurrDisplay,
              stras: oDelAddr.street || "",
              ort01: oDelAddr.city || "",
              bezei: oDelAddr.region || oDelAddr.province || "",
              regio: oDelAddr.region || oDelAddr.province || "",
              PSTLZ: oDelAddr.postalCode || "",
              landx: oDelAddr.country || "ZA",
              land1: oDelAddr.country || "ZA",
              TELF1: oSelectedOrderModel.getProperty("/customerMobile") || ""
            });
          }

          oSelectedOrderModel.setProperty("/delivery/shipToOptions", aMapped);
          var oChosen = aMapped.find(function (r) { return r.kunnr === sCurrShip; }) || aMapped[0] || null;
          if (oChosen) {
            var bHasExistingAddr = !!oSelectedOrderModel.getProperty("/delivery/deliveryAddress/formatted");
            that._applySelectedShipToRecord(oChosen, !bHasExistingAddr);
          }
        },
        error: function () {
          // Keep existing delivery address state cleanly if shiptoSet lookup is unavailable
        }
      });
    },

    onShipToSelectChange: function (oEvent) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (oUiModel && oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      var oItem = oEvent && oEvent.getParameter("selectedItem");
      if (!oItem) {
        return;
      }
      var oCtx = oItem.getBindingContext && oItem.getBindingContext("selectedOrder");
      var oShipToData = oCtx ? oCtx.getObject() : {
        kunnr: oItem.getKey(),
        name1: oItem.getText()
      };
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel) {
        return;
      }
      oSelectedOrderModel.setProperty("/delivery/userSelectedShipTo", true);
      oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", false);
      oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", "");
      oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdated", false);
      oSelectedOrderModel.setProperty("/delivery/addressCreatedCustomerNo", "");
      oSelectedOrderModel.setProperty("/delivery/deliveryAddressCustomerTitle", "");
      oSelectedOrderModel.setProperty("/delivery/deliveryAddressCustomerName", "");
      this._clearAddressNameTitleValueStates("detailSelectUpdateDelAddrTitle", "detailInputUpdateDelAddrName");
      this._applySelectedShipToRecord(oShipToData, true);
      MessageToast.show(this.getText("shipToUpdatedToast", [oSelectedOrderModel.getProperty("/delivery/shipToName") || oItem.getText()]));
    },

    _clearAddressNameTitleValueStates: function (sTitleCtrlId, sNameCtrlId) {
      [sTitleCtrlId, sNameCtrlId].forEach(function (sCtrlId) {
        var oCtrl = this.byId(sCtrlId);
        if (oCtrl && oCtrl.setValueState) {
          oCtrl.setValueState("None");
          if (oCtrl.setValueStateText) {
            oCtrl.setValueStateText("");
          }
        }
      }.bind(this));
    },

    _validateAddressNameTitleFields: function (sTitleCtrlId, sNameCtrlId, sTitleVal, sNameVal) {
      var oTitleCtrl = this.byId(sTitleCtrlId);
      var oNameCtrl = this.byId(sNameCtrlId);
      var sTrimmedTitle = String(sTitleVal || "").trim();
      var sTrimmedName = String(sNameVal || "").trim();
      var sFirstErrMsg = "";

      if (oTitleCtrl && oTitleCtrl.setValueState) {
        if (!sTrimmedTitle) {
          var sTitleErr = this.getText("valTitleMandatory");
          oTitleCtrl.setValueState("Error");
          if (oTitleCtrl.setValueStateText) {
            oTitleCtrl.setValueStateText(sTitleErr);
          }
          sFirstErrMsg = sTitleErr;
        } else {
          oTitleCtrl.setValueState("None");
          if (oTitleCtrl.setValueStateText) {
            oTitleCtrl.setValueStateText("");
          }
        }
      } else if (!sTrimmedTitle) {
        sFirstErrMsg = this.getText("valTitleMandatory");
      }

      if (oNameCtrl && oNameCtrl.setValueState) {
        var sNameErr = "";
        if (!sTrimmedName) {
          sNameErr = this.getText("valCustomerNameMandatory");
        } else if (!/^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/.test(sTrimmedName)) {
          sNameErr = this.getText("valCustomerNameAlphaOnly");
        }
        if (sNameErr) {
          oNameCtrl.setValueState("Error");
          if (oNameCtrl.setValueStateText) {
            oNameCtrl.setValueStateText(sNameErr);
          }
          if (!sFirstErrMsg) {
            sFirstErrMsg = sNameErr;
          }
        } else {
          oNameCtrl.setValueState("None");
          if (oNameCtrl.setValueStateText) {
            oNameCtrl.setValueStateText("");
          }
        }
      } else if (!sTrimmedName && !sFirstErrMsg) {
        sFirstErrMsg = this.getText("valCustomerNameMandatory");
      }

      if (sFirstErrMsg) {
        MessageBox.error(sFirstErrMsg, { title: this.getText("validationErrorTitle") });
        return false;
      }
      return true;
    },

    onUpdateDelAddrFieldChange: function () {
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel) {
        return;
      }
      oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", "");
      var sTitle = String(oSelectedOrderModel.getProperty("/delivery/deliveryAddressCustomerTitle") || "").trim();
      var sName = String(oSelectedOrderModel.getProperty("/delivery/deliveryAddressCustomerName") || "").trim();
      if (sTitle) {
        var oTitleCtrl = this.byId("detailSelectUpdateDelAddrTitle");
        if (oTitleCtrl && oTitleCtrl.setValueState) {
          oTitleCtrl.setValueState("None");
          oTitleCtrl.setValueStateText("");
        }
      }
      if (sName && /^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/.test(sName)) {
        var oNameCtrl = this.byId("detailInputUpdateDelAddrName");
        if (oNameCtrl && oNameCtrl.setValueState) {
          oNameCtrl.setValueState("None");
          oNameCtrl.setValueStateText("");
        }
      }
    },

    onOpenDeliveryAddressValidation: function () {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (oUiModel && oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      this._loadDropdownsIfNeeded();
      var that = this;
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel) {
        return;
      }
      var oOrder = oSelectedOrderModel.getData() || {};
      var oCurAddr = (oOrder.delivery && oOrder.delivery.deliveryAddress) || {};
      var oPassAddr = (oCurAddr.street || oCurAddr.city) ? oCurAddr : null;

      this.openAddressValidationDialog("Delivery Address", function (oSelectedAddress) {
        if (!oSelectedAddress) {
          return;
        }
        var sFormatted = oSelectedAddress.formatted || [
          oSelectedAddress.street,
          oSelectedAddress.city,
          oSelectedAddress.region || oSelectedAddress.province,
          oSelectedAddress.postalCode
        ].filter(Boolean).join(", ");

        var sCountryRaw = String(oSelectedAddress.country || that.getText("defaultCountrySouthAfrica") || "ZA").trim();
        var sCountryCode = (sCountryRaw.toUpperCase() === "SOUTH AFRICA" || sCountryRaw.toUpperCase() === String(that.getText("defaultCountrySouthAfrica") || "").toUpperCase())
          ? "ZA"
          : sCountryRaw.slice(0, 3);
        var sStreet = String(
          oSelectedAddress.street ||
          [oSelectedAddress.streetNumber, oSelectedAddress.streetName].filter(Boolean).join(" ") ||
          ""
        ).trim();

        var oAddrObj = {
          street: sStreet,
          streetNumber: oSelectedAddress.streetNumber || "",
          streetName: oSelectedAddress.streetName || "",
          suburb: oSelectedAddress.suburb || "",
          city: oSelectedAddress.city || "",
          postalCode: oSelectedAddress.postalCode || "",
          region: oSelectedAddress.region || oSelectedAddress.province || "",
          province: oSelectedAddress.province || oSelectedAddress.region || "",
          country: sCountryRaw,
          formatted: sFormatted,
          status: oSelectedAddress.status || "VALIDATED",
          statusState: that.formatter && that.formatter.addressStatusState ? that.formatter.addressStatusState(oSelectedAddress.status || "VALIDATED") : "Success",
          deliveryPartner: oSelectedAddress.deliveryPartner || null,
          validated: true
        };

        oSelectedOrderModel.setProperty("/delivery/deliveryAddress", oAddrObj);
        oSelectedOrderModel.setProperty("/delivery/shipToAddressParts", {
          street: sStreet,
          suburb: oSelectedAddress.suburb || "",
          city: oSelectedAddress.city || "",
          region: oSelectedAddress.region || oSelectedAddress.province || "",
          postalCode: oSelectedAddress.postalCode || "",
          country: sCountryCode
        });
        if (oSelectedAddress.deliveryPartner) {
          oSelectedOrderModel.setProperty("/delivery/deliveryPartner", oSelectedAddress.deliveryPartner);
        }
        oSelectedOrderModel.setProperty("/deliveryAddress", sFormatted);

        var sAddrStatus = String(oAddrObj.status || "").toUpperCase();
        if (sAddrStatus === "MODIFIED" || sAddrStatus === "NEW") {
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", true);
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", "");
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdated", false);
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressCustomerTitle", "");
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressCustomerName", "");
          that._clearAddressNameTitleValueStates("detailSelectUpdateDelAddrTitle", "detailInputUpdateDelAddrName");
          MessageToast.show(
            that.getText(sAddrStatus === "NEW" ? "newDeliveryAddrCaptureToast" : "modifiedDeliveryAddrCaptureToast")
          );
        } else {
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", false);
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", "");
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdated", false);
          that._clearAddressNameTitleValueStates("detailSelectUpdateDelAddrTitle", "detailInputUpdateDelAddrName");
          MessageToast.show(that.getText("deliveryAddressValidatedToast", [sFormatted]));
        }
      }, {
        partner: oOrder.customerBp || null,
        deliveryPartner: (oOrder.delivery && oOrder.delivery.deliveryPartner) || null,
        address: oPassAddr
      });
    },

    onUpdateDeliveryAddress: function () {
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      var oAddrObj = oSelectedOrderModel && oSelectedOrderModel.getProperty("/delivery/deliveryAddress");
      if (!oAddrObj) {
        MessageBox.warning(this.getText("validateDeliveryAddressFirstWarning"));
        return;
      }
      var sDelCustTitle = String(oSelectedOrderModel.getProperty("/delivery/deliveryAddressCustomerTitle") || "").trim();
      var sDelCustName = String(oSelectedOrderModel.getProperty("/delivery/deliveryAddressCustomerName") || "").trim();
      if (!this._validateAddressNameTitleFields("detailSelectUpdateDelAddrTitle", "detailInputUpdateDelAddrName", sDelCustTitle, sDelCustName)) {
        return;
      }

      var oSalesOrderManageModel = this._getSalesOrderManageODataModel();
      if (!oSalesOrderManageModel) {
        var sMissingModelMsg = this.getText("salesOrderManageModelMissing");
        oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", true);
        oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", sMissingModelMsg);
        MessageBox.error(sMissingModelMsg);
        return;
      }

      var sKunnr = String(oSelectedOrderModel.getProperty("/customerBp") || "").trim();
      var sCountryRaw = String(oAddrObj.country || "ZA").trim();
      var sCountry = (sCountryRaw.toUpperCase() === "SOUTH AFRICA" || sCountryRaw.toUpperCase() === String(this.getText("defaultCountrySouthAfrica") || "").toUpperCase())
        ? "ZA"
        : sCountryRaw.slice(0, 3);
      var sStreet = String(oAddrObj.street || [oAddrObj.streetNumber, oAddrObj.streetName].filter(Boolean).join(" ") || "").trim();
      var sPhone = String(oSelectedOrderModel.getProperty("/customerMobile") || "").trim();

      var oUpdateDelAddPayload = {
        kunnr: sKunnr,
        ORT01: String(oAddrObj.city || "").trim(),
        REGIO: String(oAddrObj.region || oAddrObj.province || "").trim(),
        STRAS: sStreet,
        LAND1: sCountry,
        PSTLZ: String(oAddrObj.postalCode || "").trim(),
        TELF1: sPhone,
        IND: "U",
        title: sDelCustTitle,
        name: sDelCustName
      };

      var bIsNewAddr = String(oAddrObj.status || "").toUpperCase() === "NEW";
      var that = this;
      oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", "");
      sap.ui.core.BusyIndicator.show(0);

      oSalesOrderManageModel.create("/update_del_addSet", oUpdateDelAddPayload, {
        success: function (oData) {
          sap.ui.core.BusyIndicator.hide();
          var sFallbackErr = that.getText(bIsNewAddr ? "addNewDeliveryAddressFailed" : "updateDeliveryAddressFailed");
          var sBackendErr = that._extractBackendEntityError(oData, sFallbackErr);
          if (sBackendErr) {
            oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", true);
            oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", sBackendErr);
            MessageBox.error(sBackendErr, {
              title: that.getText(bIsNewAddr ? "addNewDeliveryAddressErrorTitle" : "deliveryAddressUpdateErrorTitle")
            });
            return;
          }

          var oResData = (oData && oData.d && typeof oData.d === "object") ? oData.d : oData;
          var sCreatedDelCustomerNo = String(
            (oResData && (
              oResData.kunnr || oResData.Kunnr || oResData.KUNNR ||
              oResData.CustomerID || oResData.CustomerId || oResData.customerId || oResData.Customer ||
              oResData.bpId || oResData.BpId || oResData.bpNumber || oResData.BpNumber || oResData.coBpId ||
              oResData.ShipToPartnerID || oResData.shipToPartnerId
            )) || ""
          ).trim();

          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", false);
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", "");
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdated", true);
          if (sCreatedDelCustomerNo) {
            var sCreatedDisp = sDelCustName ? (sCreatedDelCustomerNo + " - " + sDelCustName) : sCreatedDelCustomerNo;
            oSelectedOrderModel.setProperty("/delivery/addressCreatedCustomerNo", sCreatedDelCustomerNo);
            oSelectedOrderModel.setProperty("/delivery/shipTo", sCreatedDelCustomerNo);
            oSelectedOrderModel.setProperty("/delivery/shipToName", sCreatedDisp);
            oSelectedOrderModel.setProperty("/delivery/shipToPartnerName", sDelCustName || sCreatedDelCustomerNo);
            oSelectedOrderModel.setProperty("/delivery/deliveryPartner", sCreatedDelCustomerNo);
            oSelectedOrderModel.setProperty("/shipToParty", sCreatedDelCustomerNo);
            that._loadShipToOptions(sCreatedDelCustomerNo);
          }
          MessageToast.show(that.getText(bIsNewAddr ? "newDeliveryAddressAddedToast" : "deliveryAddressUpdatedToast"));
        },
        error: function (oError) {
          sap.ui.core.BusyIndicator.hide();
          var sFallbackErr = that.getText(bIsNewAddr ? "addNewDeliveryAddressRetryError" : "updateDeliveryAddressRetryError");
          var sErrMsg = that._extractODataErrorMessage(oError, sFallbackErr);
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdatePending", true);
          oSelectedOrderModel.setProperty("/delivery/deliveryAddressUpdateError", sErrMsg);
          MessageBox.error(sErrMsg, {
            title: that.getText(bIsNewAddr ? "addNewDeliveryAddressErrorTitle" : "deliveryAddressUpdateErrorTitle")
          });
        }
      });
    },

    onPosTransactionChange: function () {
      MessageToast.show(this.getText("posTransactionUpdatedToast"));
    },

    onRejectionReasonChange: function (oEvent) {
      var oSource = oEvent && oEvent.getSource && oEvent.getSource();
      var oSelectedItem = oEvent && oEvent.getParameter && oEvent.getParameter("selectedItem");
      var oCtx = oSource && oSource.getBindingContext && oSource.getBindingContext("selectedOrder");
      var oModel = this.getView() && this.getView().getModel("selectedOrder");
      if (oCtx && oModel) {
        var sKey = oSelectedItem
          ? (oSelectedItem.getKey() || "").trim()
          : (oSource && oSource.getSelectedKey ? String(oSource.getSelectedKey() || "").trim() : "");
        var sText = oSelectedItem ? (oSelectedItem.getText() || "").trim() : "";
        oModel.setProperty(oCtx.getPath() + "/rejReason", sKey);
        oModel.setProperty(oCtx.getPath() + "/rejReasonText", sText);
      }
      MessageToast.show(this.getText("rejectionReasonUpdatedToast"));
    },

    _loadSalesPersonSet: function (bForceRefresh) {
      if (this._oSalesPersonLoadPromise && !bForceRefresh) {
        return this._oSalesPersonLoadPromise;
      }

      var oODataModel = this._getSalesOrderManageODataModel();
      var that = this;
      this._bSalesPersonsLoaded = false;
      this._bSalesPersonsLoadError = false;

      var fnProcessResults = function (oData) {
        var aResults = (oData && oData.results)
          ? oData.results
          : (Array.isArray(oData) ? oData : []);
        var mMap = {};
        aResults.forEach(function (oSp) {
          if (!oSp || typeof oSp !== "object") {
            return;
          }
          var sPernr = String(oSp.Pernr || oSp.pernr || oSp.PERNR || oSp.Salesper || oSp.salesper || "").trim();
          if (!sPernr) {
            return;
          }
          mMap[sPernr] = oSp;
          var sStripped = sPernr.replace(/^0+/, "") || "0";
          if (!mMap[sStripped]) {
            mMap[sStripped] = oSp;
          }
        });
        that._aSalesPersons = aResults;
        that._mSalesPersonMap = mMap;
        that._bSalesPersonsLoaded = true;
        that._bSalesPersonsLoadError = false;
        return aResults;
      };

      this._oSalesPersonLoadPromise = new Promise(function (resolve) {
        var fnReadPath = function (sEntityPath, fnOnErrorFallback) {
          oODataModel.read(sEntityPath, {
            success: function (oData) {
              resolve(fnProcessResults(oData));
            },
            error: function (oErr) {
              if (typeof fnOnErrorFallback === "function") {
                fnOnErrorFallback(oErr);
                return;
              }
              that._aSalesPersons = that._aSalesPersons || [];
              that._mSalesPersonMap = that._mSalesPersonMap || {};
              that._bSalesPersonsLoaded = false;
              that._bSalesPersonsLoadError = true;
              resolve(that._aSalesPersons);
            }
          });
        };

        fnReadPath("/salespersonSet", function () {
          fnReadPath("/SALESPERSONSET");
        });
      });

      return this._oSalesPersonLoadPromise;
    },

    _findSalesPersonRecord: function (sVal) {
      var sTrimmed = String(sVal || "").trim();
      if (!sTrimmed || !this._mSalesPersonMap) {
        return null;
      }
      var sStripped = sTrimmed.replace(/^0+/, "") || "0";
      return this._mSalesPersonMap[sTrimmed] || this._mSalesPersonMap[sStripped] || null;
    },

    _validateSalesPersonIdValue: function (sVal, bRequired) {
      var sTrimmed = String(sVal || "").trim();
      if (!sTrimmed) {
        return bRequired === false ? "" : this.getText("salesPersonIdRequiredError");
      }
      if (!/^\d{1,6}$/.test(sTrimmed)) {
        return this.getText("salesPersonIdNumericError");
      }
      if (this._bSalesPersonsLoaded && !this._bSalesPersonsLoadError) {
        if (!this._findSalesPersonRecord(sTrimmed)) {
          return this.getText("salesPersonIdNotFoundError");
        }
      }
      return "";
    },

    _showSalesPersonNotFoundToast: function (sPath, sSpId, sError) {
      var sNotFoundMsg = this.getText("salesPersonIdNotFoundError");
      if (!sError || sError !== sNotFoundMsg) {
        return;
      }
      var sKey = String(sPath || "") + "|" + String(sSpId || "");
      var iNow = Date.now();
      if (this._oLastSpNotFoundToast &&
          this._oLastSpNotFoundToast.key === sKey &&
          (iNow - this._oLastSpNotFoundToast.ts) < 500) {
        return;
      }
      this._oLastSpNotFoundToast = { key: sKey, ts: iNow };
      MessageToast.show(sError);
    },

    _validateSalesPersonInputControl: function (oInput, sRaw, bSkipEmptyError) {
      if (!oInput) {
        return;
      }
      var sDigits = String(sRaw || "").replace(/\D/g, "").slice(0, 6);
      if (sDigits !== String(sRaw || "")) {
        oInput.setValue(sDigits);
      }
      var oCtx = oInput.getBindingContext("selectedOrder");
      if (!oCtx) {
        return;
      }
      var oModel = oCtx.getModel();
      var sPath = oCtx.getPath();
      oModel.setProperty(sPath + "/salesPersonId", sDigits);

      if (!sDigits) {
        if (!bSkipEmptyError) {
          oModel.setProperty(sPath + "/salesPersonIdError", this.getText("salesPersonIdRequiredError"));
        }
        return;
      }

      if (!this._bSalesPersonsLoaded && !this._bSalesPersonsLoadError) {
        var that = this;
        this._loadSalesPersonSet().then(function () {
          var sCurrent = String(oModel.getProperty(sPath + "/salesPersonId") || "").trim();
          var sAsyncErr = that._validateSalesPersonIdValue(sCurrent, true);
          oModel.setProperty(sPath + "/salesPersonIdError", sAsyncErr);
          that._showSalesPersonNotFoundToast(sPath, sCurrent, sAsyncErr);
        });
        return;
      }

      var sSyncErr = this._validateSalesPersonIdValue(sDigits, true);
      oModel.setProperty(sPath + "/salesPersonIdError", sSyncErr);
      this._showSalesPersonNotFoundToast(sPath, sDigits, sSyncErr);
    },

    onSalesPersonIdLiveChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var sRaw = oEvent.getParameter("value");
      if (sRaw === undefined) {
        sRaw = oInput.getValue();
      }
      var sDigits = String(sRaw || "").replace(/\D/g, "").slice(0, 6);
      if (sDigits !== String(sRaw || "")) {
        oInput.setValue(sDigits);
      }
      var oCtx = oInput.getBindingContext("selectedOrder");
      if (oCtx) {
        var oModel = oCtx.getModel();
        var sPath = oCtx.getPath();
        oModel.setProperty(sPath + "/salesPersonId", sDigits);
        oModel.setProperty(
          sPath + "/salesPersonIdError",
          sDigits ? "" : this.getText("salesPersonIdRequiredError")
        );
      }
    },

    onSalesPersonIdChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var sRaw = oEvent.getParameter("value");
      if (sRaw === undefined) {
        sRaw = oInput.getValue();
      }
      this._validateSalesPersonInputControl(oInput, sRaw, false);
    },

    onSiteLiveChange: function (oEvent) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (oUiModel && oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      var oInput = oEvent.getSource();
      var sRaw = oEvent.getParameter("value");
      if (sRaw === undefined) {
        sRaw = oInput.getValue();
      }
      var sClean = String(sRaw || "").replace(/\s+/g, "").toUpperCase().slice(0, 4);
      if (sClean !== String(sRaw || "")) {
        oInput.setValue(sClean);
      }
      var oCtx = oInput.getBindingContext("selectedOrder");
      if (oCtx) {
        var oModel = oCtx.getModel();
        var sPath = oCtx.getPath();
        oModel.setProperty(sPath + "/site", sClean);
        oModel.setProperty(sPath + "/_siteEdited", true);
      }
    },

    onSiteChange: function (oEvent) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (oUiModel && oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      var oInput = oEvent.getSource();
      var sRaw = oEvent.getParameter("value");
      if (sRaw === undefined) {
        sRaw = oInput.getValue();
      }
      var sClean = String(sRaw || "").trim().toUpperCase().slice(0, 4);
      if (sClean !== String(sRaw || "")) {
        oInput.setValue(sClean);
      }
      var oCtx = oInput.getBindingContext("selectedOrder");
      if (oCtx) {
        var oModel = oCtx.getModel();
        var sPath = oCtx.getPath();
        oModel.setProperty(sPath + "/site", sClean);
        oModel.setProperty(sPath + "/_siteEdited", true);
      }
    },

    _recalculateOrderTotals: function () {
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel) {
        return;
      }
      var aItems = oSelectedOrderModel.getProperty("/items") || [];
      var fNet = aItems.reduce(function (sum, it) {
        return sum + (Number(it.netValue) || 0);
      }, 0);
      var fPrevVat = Number(oSelectedOrderModel.getProperty("/pricing/vat") || 0);
      var fPrevFreight = Number(oSelectedOrderModel.getProperty("/pricing/deliveryFee") || 0);
      var fVat = fPrevVat;
      var fTotal = +(fNet + fVat + fPrevFreight).toFixed(2);
      oSelectedOrderModel.setProperty("/pricing/netValue", fNet);
      oSelectedOrderModel.setProperty("/pricing/vat", fVat);
      oSelectedOrderModel.setProperty("/pricing/total", fTotal);
      oSelectedOrderModel.setProperty("/totalAmount", fTotal);
      oSelectedOrderModel.setProperty("/financial/totalPriceInclTax", fTotal);
    },

    onDecreaseItemQty: function (oEvent) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (oUiModel && oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      var oCtx = oEvent.getSource().getBindingContext("selectedOrder");
      if (oCtx) {
        var oModel = this.getView().getModel("selectedOrder");
        var iQty = Number(oCtx.getProperty("qty") || 1);
        if (iQty > 1) {
          var sPath = oCtx.getPath();
          var iNewQty = iQty - 1;
          var nPrice = Number(oCtx.getProperty("netPrice") || 0);
          oModel.setProperty(sPath + "/qty", iNewQty);
          oModel.setProperty(sPath + "/netValue", +(iNewQty * nPrice).toFixed(2));
          this._recalculateOrderTotals();
        }
      }
    },

    onIncreaseItemQty: function (oEvent) {
      var oUiModel = this.getView() && this.getView().getModel("ui");
      if (oUiModel && oUiModel.getProperty("/isZeroRequestedDownpayment")) {
        return;
      }
      var oCtx = oEvent.getSource().getBindingContext("selectedOrder");
      if (oCtx) {
        var oModel = this.getView().getModel("selectedOrder");
        var iQty = Number(oCtx.getProperty("qty") || 1);
        var sPath = oCtx.getPath();
        var iNewQty = iQty + 1;
        var nPrice = Number(oCtx.getProperty("netPrice") || 0);
        oModel.setProperty(sPath + "/qty", iNewQty);
        oModel.setProperty(sPath + "/netValue", +(iNewQty * nPrice).toFixed(2));
        this._recalculateOrderTotals();
      }
    },

    onRemoveItem: function (oEvent) {
      var oCtx = oEvent.getSource().getBindingContext("selectedOrder");
      if (oCtx) {
        var sPath = oCtx.getPath();
        var iIdx = parseInt(sPath.split("/").pop(), 10);
        var oModel = this.getView().getModel("selectedOrder");
        var aItems = oModel.getProperty("/items") || [];
        aItems.splice(iIdx, 1);
        oModel.setProperty("/items", aItems);
        this._recalculateOrderTotals();
        MessageToast.show(this.getText("itemRemovedToast"));
      }
    },

    _getResolvedSite: function (sArticle) {
      var oFilterModel = this.getView() && this.getView().getModel("filterModel");
      var sFilterSite = (oFilterModel && oFilterModel.getProperty("/site")) || "";
      if (sFilterSite) {
        return String(sFilterSite).trim();
      }

      var oSelectedOrderModel = this.getView() && this.getView().getModel("selectedOrder");
      var sSupplyingSite = (oSelectedOrderModel && oSelectedOrderModel.getProperty("/supplyingSite")) || "";
      if (sSupplyingSite) {
        return String(sSupplyingSite).trim();
      }

      var aItems = (oSelectedOrderModel && oSelectedOrderModel.getProperty("/items")) || [];
      for (var j = 0; j < aItems.length; j++) {
        if (aItems[j] && aItems[j].site) {
          return String(aItems[j].site).trim();
        }
      }

      var oAppState = this.getModel("appState");
      var aSites = (oAppState && oAppState.getProperty("/sites")) || [];
      if (sArticle && Array.isArray(aSites)) {
        for (var i = 0; i < aSites.length; i++) {
          if (aSites[i] && aSites[i].Article === sArticle && aSites[i].Site) {
            return aSites[i].Site;
          }
        }
      }
      var sDefaultSite = oAppState && oAppState.getProperty("/defaultSite");
      if (sDefaultSite) {
        return sDefaultSite;
      }
      if (Array.isArray(aSites) && aSites.length > 0 && aSites[0] && aSites[0].Site) {
        return aSites[0].Site;
      }
      return "";
    },

    _loadSiteValueHelp: function (fnCallback) {
      var oODataModel = this._getSalesOrderManageODataModel();
      var oFilterModel = this.getView() && this.getView().getModel("filterModel");
      var oAppState = this.getModel("appState");
      if (!oAppState && this.getView()) {
        oAppState = new JSONModel({ sites: [], defaultSite: "" });
        this.getView().setModel(oAppState, "appState");
      }
      var that = this;

      oODataModel.read("/SiteValueHelpSet", {
        success: function (oData) {
          var aResults = (oData && oData.results) ? oData.results : [];
          var sFirstSite = "";
          for (var i = 0; i < aResults.length; i++) {
            if (aResults[i] && aResults[i].Site) {
              sFirstSite = aResults[i].Site;
              break;
            }
          }
          if (oAppState) {
            oAppState.setProperty("/sites", aResults);
            if (sFirstSite) {
              oAppState.setProperty("/defaultSite", sFirstSite);
            }
          }
          if (oFilterModel && sFirstSite && !oFilterModel.getProperty("/site")) {
            oFilterModel.setProperty("/site", sFirstSite);
          }
          if (typeof fnCallback === "function") {
            fnCallback(aResults, sFirstSite);
          }
        },
        error: function (oError) {
          that._showBackendError(oError, that.getText("siteLoadErrorTitle"));
          if (typeof fnCallback === "function") {
            fnCallback([], "");
          }
        }
      });
    },

    _loadArticleListFromOData: function (sSearchTerm, fnCallback) {
      var oView = this.getView();
      var oArtListModel = oView.getModel("artList") || this.getModel("artList");
      if (!oArtListModel) {
        oArtListModel = new JSONModel({ results: [] });
        oView.setModel(oArtListModel, "artList");
      }

      var oFilterModel = oView.getModel("filterModel");
      if (!oFilterModel) {
        oFilterModel = new JSONModel({
          search: "",
          userId: "259703",
          site: this._getResolvedSite(),
          promoMember: ""
        });
        oView.setModel(oFilterModel, "filterModel");
      } else if (!oFilterModel.getProperty("/site")) {
        var sResolved = this._getResolvedSite();
        if (sResolved) {
          oFilterModel.setProperty("/site", sResolved);
        }
      }

      if (sSearchTerm !== undefined) {
        oFilterModel.setProperty("/search", sSearchTerm);
      }

      var sSearch = (oFilterModel.getProperty("/search") || "").trim();
      var oTable = Fragment.byId(oView.getId(), "selectProductTable");
      if (!sSearch) {
        if (oTable) {
          oTable.setBusy(false);
        }
        oArtListModel.setProperty("/results", []);
        oArtListModel.refresh(true);
        if (typeof fnCallback === "function") {
          fnCallback([]);
        }
        return;
      }

      var aFilters = [];
      aFilters.push(new Filter("search", FilterOperator.EQ, sSearch));
      var sUserId = (oFilterModel.getProperty("/userId") || "259703").trim();
      if (sUserId) {
        aFilters.push(new Filter("userId", FilterOperator.EQ, sUserId));
      }

      var oSelectedOrderModel = oView.getModel("selectedOrder");
      var sSite = (oFilterModel.getProperty("/site") || this._getResolvedSite() || "").trim();
      var sBaseSite = sSite ? sSite.split("|")[0].trim() : "";
      var sSalesOrdType = String((oSelectedOrderModel && oSelectedOrderModel.getProperty("/orderType")) || "").trim();
      var sSiteFilter = sBaseSite
        ? (sSalesOrdType ? (sBaseSite + "|" + sSalesOrdType) : sBaseSite)
        : (sSalesOrdType ? ("|" + sSalesOrdType) : "");
      if (sSiteFilter) {
        aFilters.push(new Filter("site", FilterOperator.EQ, sSiteFilter));
      }

      var sPromo = (oFilterModel.getProperty("/promoMember") || "").trim();
      if (sPromo) {
        aFilters.push(new Filter("promoMember", FilterOperator.EQ, sPromo));
      }

      var oODataModel = this._getSalesOrderManageODataModel();
      if (oTable) {
        oTable.setBusyIndicatorDelay(0);
        oTable.setBusy(true);
      }
      var that = this;

      oODataModel.read("/ArticleListSet", {
        filters: aFilters,
        success: function (oData) {
          if (oTable) {
            oTable.setBusy(false);
          }
          var aResults = (oData && oData.results) ? oData.results : [];
          oArtListModel.setProperty("/results", aResults);
          oArtListModel.refresh(true);
          if (typeof fnCallback === "function") {
            fnCallback(aResults);
          }
        },
        error: function (oError) {
          if (oTable) {
            oTable.setBusy(false);
          }
          oArtListModel.setProperty("/results", []);
          oArtListModel.refresh(true);
          that._showBackendError(oError, that.getText("articleSearchErrorTitle"));
          if (typeof fnCallback === "function") {
            fnCallback([]);
          }
        }
      });
    },

    onOpenAddArticleDialog: function () {
      var oView = this.getView();
      var that = this;

      var oAppState = this.getModel("appState");
      if (!oAppState && oView) {
        oAppState = new JSONModel({ sites: [], defaultSite: this._getResolvedSite() });
        oView.setModel(oAppState, "appState");
      }

      var oFilterModel = oView.getModel("filterModel");
      if (oFilterModel) {
        oFilterModel.setProperty("/search", "");
      }

      var oArtListModel = oView.getModel("artList") || this.getModel("artList");
      if (!oArtListModel) {
        oArtListModel = new JSONModel({ results: [] });
        oView.setModel(oArtListModel, "artList");
      } else {
        oArtListModel.setProperty("/results", []);
        oArtListModel.refresh(true);
      }

      var fnResetTable = function () {
        var oTable = Fragment.byId(oView.getId(), "selectProductTable");
        if (oTable) {
          oTable.setBusy(false);
          if (oTable.getBinding("items")) {
            oTable.getBinding("items").filter([]);
          }
          if (oTable.removeSelections) {
            oTable.removeSelections(true);
          }
        }
      };
      fnResetTable();

      if (!this._getResolvedSite()) {
        this._loadSiteValueHelp();
      }

      var oExistingDialog = this.byId("addArticleDialog");
      if (oExistingDialog) {
        oExistingDialog.open();
        return;
      }

      if (!this._pAddArticleDialog) {
        this._pAddArticleDialog = Fragment.load({
          id: oView.getId(),
          name: "sap.ui.salesorder.store.view.fragments.AddArticleDialog",
          controller: this
        }).then(function (oDialog) {
          oView.addDependent(oDialog);
          return oDialog;
        }).catch(function (oErr) {
          that._pAddArticleDialog = null;
          console.error("Error loading AddArticleDialog:", oErr);
          MessageToast.show(that.getText("selectProductOpenErrorToast", [oErr.message || oErr]));
        });
      }

      if (this._pAddArticleDialog) {
        this._pAddArticleDialog.then(function (oDialog) {
          if (oDialog) {
            fnResetTable();
            oDialog.open();
          }
        });
      }
    },

    onCloseAddArticleDialog: function () {
      var oExistingDialog = this.byId("addArticleDialog");
      if (oExistingDialog) {
        oExistingDialog.close();
      } else if (this._pAddArticleDialog) {
        this._pAddArticleDialog.then(function (oDialog) {
          if (oDialog) {
            oDialog.close();
          }
        });
      }
    },

    onLiveSearchDialogProducts: function (oEvent) {
      var sQuery = oEvent.getParameter("query");
      if (sQuery === undefined || sQuery === null) {
        sQuery = oEvent.getSource && typeof oEvent.getSource().getValue === "function" ? oEvent.getSource().getValue() : "";
      }
      this._loadArticleListFromOData(String(sQuery || "").trim());
    },

    onSelectProductFromDialogRow: function (oEvent) {
      var oTable = oEvent.getSource();
      var oListItem = oEvent.getParameter("listItem");
      if (!oListItem && oTable && oTable.getSelectedItem) {
        oListItem = oTable.getSelectedItem();
      }
      if (oListItem) {
        var oCtx = oListItem.getBindingContext("artList") || oListItem.getBindingContext();
        var oProduct = oCtx ? oCtx.getObject() : null;
        this._addProductObjectToOrder(oProduct);
      }
      if (oTable && oTable.removeSelections) {
        oTable.removeSelections(true);
      }
    },

    _addProductObjectToOrder: function (oProduct) {
      if (!oProduct) {
        return;
      }
      var oSelectedOrderModel = this.getView().getModel("selectedOrder");
      if (!oSelectedOrderModel) {
        return;
      }

      var aItems = oSelectedOrderModel.getProperty("/items") || [];
      var sArtNum = String(oProduct.articleNumber || oProduct.articleId || "").trim();
      var sDesc = String(oProduct.description || oProduct.name || sArtNum).trim();
      var sSite = String(oProduct.site || oProduct.articleSite || this._getResolvedSite(sArtNum) || "").trim();
      var fPrice = parseFloat(oProduct.priceVat || oProduct.priceGross || oProduct.price || 0);
      if (isNaN(fPrice)) {
        fPrice = 0;
      }
      var nAvailQty = !isNaN(parseFloat(oProduct.articleAvailQty))
        ? parseFloat(oProduct.articleAvailQty)
        : (!isNaN(parseFloat(oProduct.inStock)) ? parseFloat(oProduct.inStock) : 1);
      var sItemCat = String(oProduct.ItemCatagory || oProduct.itemCat || "TAN").trim();
      var sCurrency = String(oSelectedOrderModel.getProperty("/currency") || "ZAR").trim();
      var sReqDate = String((this._oRawSalesOrder && this._oRawSalesOrder.RequestedDate) || oSelectedOrderModel.getProperty("/requestedDeliveryDate") || "").trim();

      var oExisting = null;
      for (var i = 0; i < aItems.length; i++) {
        if (aItems[i] && String(aItems[i].articleId) === sArtNum && !aItems[i].isSubItem && (!sSite || String(aItems[i].site || "") === sSite)) {
          oExisting = aItems[i];
          break;
        }
      }

      if (oExisting) {
        oExisting.qty = Number(oExisting.qty || 0) + 1;
        oExisting.netValue = +(oExisting.qty * Number(oExisting.netPrice || fPrice)).toFixed(2);
      } else {
        var nMaxItemNo = 0;
        for (var j = 0; j < aItems.length; j++) {
          var nCurr = parseInt(aItems[j].item || aItems[j].rawItemNumber, 10);
          if (!isNaN(nCurr) && nCurr > nMaxItemNo) {
            nMaxItemNo = nCurr;
          }
        }
        var nNextItemNo = nMaxItemNo + 10;
        var sRawItemNo = String(nNextItemNo);
        while (sRawItemNo.length < 6) {
          sRawItemNo = "0" + sRawItemNo;
        }

        aItems.push({
          item: String(nNextItemNo),
          rawItemNumber: sRawItemNo,
          articleId: sArtNum,
          description: sDesc,
          name: sDesc,
          qty: 1,
          availableQty: nAvailQty,
          um: this.getText("eaUnit"),
          unitofMeasureTxt: this.getText("eaUnit"),
          currency: sCurrency,
          requestedDeliveryDate: sReqDate,
          estimatedDeliveryDate: sReqDate,
          quantityStatusCode: "",
          deliveryStatusCode: "",
          netPrice: fPrice,
          netValue: +fPrice.toFixed(2),
          salesPersonId: "",
          salesPersonIdError: "",
          isNewItem: true,
          site: sSite,
          itemCat: sItemCat,
          extendedGuarantee: "-",
          rejReason: ""
        });
      }

      oSelectedOrderModel.setProperty("/items", aItems);
      this._recalculateOrderTotals();
      oSelectedOrderModel.refresh(true);
      this.onCloseAddArticleDialog();
      MessageToast.show(this.getText("addedArticleToOrderToast", [sDesc, sArtNum]));
    },

    _createAttachmentBlobUrl: function (oAttachment) {
      if (!oAttachment) {
        return "";
      }
      var sUrl = oAttachment.url || "";
      if (!sUrl && oAttachment.FileData) {
        if (String(oAttachment.FileData).indexOf("data:") === 0) {
          sUrl = oAttachment.FileData;
        } else {
          var oInfo = this._detectAttachmentInfo(oAttachment);
          sUrl = "data:" + oInfo.mimeType + ";base64," + oInfo.cleanBase64;
        }
      }
      if (!sUrl) {
        return "";
      }
      if (sUrl.indexOf("data:") === 0) {
        try {
          var aParts = sUrl.split(",");
          var aMimeMatch = aParts[0].match(/:(.*?);/);
          var sMimeType = aMimeMatch ? aMimeMatch[1] : (oAttachment.fileType || "application/octet-stream");
          var sByteChars = atob(aParts[1]);
          var aByteNums = new Array(sByteChars.length);
          for (var i = 0; i < sByteChars.length; i++) {
            aByteNums[i] = sByteChars.charCodeAt(i);
          }
          var oBlob = new Blob([new Uint8Array(aByteNums)], { type: sMimeType });
          return URL.createObjectURL(oBlob);
        } catch (err) {
          return sUrl;
        }
      }
      return sUrl;
    },

    _downloadAttachmentFile: function (oAttachment) {
      if (!oAttachment) {
        return;
      }
      var oInfo = this._detectAttachmentInfo(oAttachment);
      var sFileName = oAttachment.fileName || oInfo.fileName || oAttachment.Descr || oAttachment.AttaId || this.getText("attachmentDefaultName");
      var sBlobUrl = this._createAttachmentBlobUrl(oAttachment);

      if (!sBlobUrl) {
        MessageToast.show(this.getText("attachmentContentUnavailable"));
        return;
      }

      var oLink = document.createElement("a");
      oLink.href = sBlobUrl;
      oLink.download = sFileName;
      document.body.appendChild(oLink);
      oLink.click();
      document.body.removeChild(oLink);

      if (sBlobUrl.indexOf("blob:") === 0) {
        setTimeout(function () {
          URL.revokeObjectURL(sBlobUrl);
        }, 5000);
      }
      MessageToast.show(this.getText("downloadingFileToast", [sFileName]));
    },

    _openOrDownloadAttachment: function (oAttachment) {
      if (!oAttachment) {
        return;
      }
      var oInfo = this._detectAttachmentInfo(oAttachment);
      var isPdf = oAttachment.isPdf || oInfo.isPdf;
      var isImage = !isPdf && (oAttachment.isImage || oInfo.isImage);
      var sTitle = oAttachment.Descr || oAttachment.fileName || oInfo.fileName || oAttachment.AttaId || this.getText("attachmentPreviewDefaultTitle");

      if (isPdf || isImage) {
        var sPreviewUrl = this._createAttachmentBlobUrl(oAttachment);
        if (!sPreviewUrl) {
          MessageToast.show(this.getText("attachmentContentUnavailable"));
          return;
        }

        if (this._sActivePreviewBlobUrl && this._sActivePreviewBlobUrl.indexOf("blob:") === 0) {
          URL.revokeObjectURL(this._sActivePreviewBlobUrl);
          this._sActivePreviewBlobUrl = "";
        }
        if (sPreviewUrl.indexOf("blob:") === 0) {
          this._sActivePreviewBlobUrl = sPreviewUrl;
        }

        var oPreviewModel = this.getView().getModel("preview");
        if (oPreviewModel) {
          oPreviewModel.setData({
            title: sTitle,
            isPdf: isPdf,
            isImage: isImage,
            src: isImage ? sPreviewUrl : "",
            pdfHtml: isPdf ? "<iframe src=\"" + sPreviewUrl + "#toolbar=1&navpanes=1\" class=\"attachmentPreviewPdfFrame\" title=\"" + this.getText("pdfPreviewIframeTitle") + "\"></iframe>" : "",
            attachment: oAttachment
          });
        }

        var oDialog = this.byId("attachmentPreviewDialog");
        if (oDialog) {
          oDialog.open();
        }
        return;
      }

      this._downloadAttachmentFile(oAttachment);
    },

    onAttachmentPress: function (oEvent) {
      var oSource = oEvent && oEvent.getSource && oEvent.getSource();
      var oContext = oSource && oSource.getBindingContext("selectedOrder");
      var oAttachment = oContext ? oContext.getObject() : null;
      if (!oAttachment) {
        return;
      }

      if (oAttachment.url || oAttachment.FileData) {
        this._openOrDownloadAttachment(oAttachment);
        return;
      }

      // If binary content wasn't returned in the list call, attempt single-entity read by AttaId
      if (oAttachment.AttaId) {
        var oManageModel = this._getSalesOrderManageODataModel();
        var sDocPath = "/Doc_viewSet('" + encodeURIComponent(oAttachment.AttaId) + "')";
        var that = this;
        oManageModel.read(sDocPath, {
          success: function (oDocData) {
            if (oDocData && oDocData.FileData) {
              var aMapped = that._mapODataAttachments([Object.assign({}, oAttachment, oDocData)]);
              if (aMapped && aMapped.length > 0) {
                var oCtxModel = that.getView().getModel("selectedOrder");
                var sPath = oContext.getPath();
                if (oCtxModel && sPath) {
                  oCtxModel.setProperty(sPath, aMapped[0]);
                }
                that._openOrDownloadAttachment(aMapped[0]);
                return;
              }
            }
            MessageToast.show(that.getText("attachmentContentUnavailable"));
          },
          error: function () {
            MessageToast.show(that.getText("attachmentContentUnavailable"));
          }
        });
        return;
      }

      MessageToast.show(this.getText("attachmentContentUnavailable"));
    },

    onDownloadPreviewAttachment: function () {
      var oPreviewModel = this.getView().getModel("preview");
      var oAttachment = oPreviewModel && oPreviewModel.getProperty("/attachment");
      if (oAttachment) {
        this._downloadAttachmentFile(oAttachment);
      }
    },

    onCloseAttachmentPreview: function () {
      var oDialog = this.byId("attachmentPreviewDialog");
      if (oDialog) {
        oDialog.close();
      }
    },

    onAttachmentPreviewAfterClose: function () {
      var oPreviewModel = this.getView().getModel("preview");
      if (oPreviewModel) {
        oPreviewModel.setData({
          title: "",
          isPdf: false,
          isImage: false,
          src: "",
          pdfHtml: "",
          attachment: null
        });
      }
      if (this._sActivePreviewBlobUrl && this._sActivePreviewBlobUrl.indexOf("blob:") === 0) {
        URL.revokeObjectURL(this._sActivePreviewBlobUrl);
        this._sActivePreviewBlobUrl = "";
      }
    }
  });
});