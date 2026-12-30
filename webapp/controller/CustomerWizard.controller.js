sap.ui.define([
  "sap/ui/salesorder/store/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/ui/core/Fragment",
  "sap/m/MessageToast",
  "sap/m/MessageBox",
  "sap/m/MessagePopover",
  "sap/m/MessageItem",
  "sap/ui/model/Filter",
  "sap/ui/model/FilterOperator",
  "sap/ui/salesorder/store/model/models",
  "sap/m/StepInput",
  "sap/m/Button",
  "sap/ui/salesorder/store/utils/BasicDetailsValidation",
  "sap/m/VBox",
  "sap/m/HBox",
  "sap/m/Text",
  "sap/m/Image",
  "sap/ui/core/Icon",
  "sap/ui/core/CustomData"
], function (BaseController, JSONModel, Fragment, MessageToast, MessageBox, MessagePopover, MessageItem, Filter, FilterOperator, models, StepInput, Button, BasicDetailsValidation, VBox, HBox, Text, Image, Icon, CustomData) {
  "use strict";

  return BaseController.extend("sap.ui.salesorder.store.controller.CustomerWizard", {
    onInit: function () {
      var oWizardModel = new JSONModel({
        searchPanelExpanded: true,
        showNewCustomerCapture: false,
        isCreatingNewCustomer: false,
        customerSelected: false,
        addressValidated: false,
        isNewlyCreatedCustomer: false,
        newCustomerTypeIndex: 0,
        searchCriteria: {
          customerName: "",
          mobile: "",
          email: "",
          customerNumber: "",
          idNumber: "",
          orderOrAccountNo: "",
          dealNumber: "",
          plusMoreNumber: ""
        },
        productSearchQuery: "",
        selectedCategory: "All",
        orderCreated: false,
        showUpdateCustomerAddress: false,
        customerAddressUpdateError: ""
      });
      this.getView().setModel(oWizardModel, "wizardModel");

      // FilterModel for backend OData queries with oModel.read
      var oFilterModel = new JSONModel({
        search: "",
        userId: "259703",
        site: "",
        promoMember: ""
      });
      this.getView().setModel(oFilterModel, "filterModel");

      // Ensure Step 1 is unvalidated until customer is selected or created
      var oStepCustomer = this.byId("stepCustomer");
      if (oStepCustomer) {
        oStepCustomer.setValidated(false);
      }

      // Ensure Step 2 is validated based on current marketing selection
      this._updateConsentStepValidation();

      // Ensure Step 3 (Order Type) and Step 4 (Cart) TV License state & validation are synced
      this._syncTvLicenseState();

      // Ensure pricing is initialized
      this.recalculateTotals();
      this._updatePendingActionText();

      // Setup DatePicker limits (must be at least 18 years old)
      this._setupDatePickerLimits();

      // Initialize messages model for MessagePopover
      var oMessageModel = new JSONModel([]);
      this.getView().setModel(oMessageModel, "messages");

      var that = this;
      this._oMessagePopover = new MessagePopover({
        activeTitlePress: function (oEvt) {
          var oItem = oEvt.getParameter("item");
          var oBindingContext = oItem.getBindingContext("messages");
          if (oBindingContext) {
            var sControlId = oBindingContext.getProperty("controlId");
            if (sControlId) {
              var oCtrl = that.byId(sControlId);
              if (oCtrl && oCtrl.focus) {
                oCtrl.focus();
              }
            }
          }
        },
        items: {
          path: "messages>/",
          template: new MessageItem({
            type: "{messages>type}",
            title: "{messages>title}",
            description: "{messages>description}",
            subtitle: "{messages>subtitle}"
          })
        }
      });
      this.getView().addDependent(this._oMessagePopover);
      this.callDropDownsSet();
      this._loadSiteValueHelp();
      this._loadSalesPersonSet();
      this._loadOrgStructSet();
      this._loadDeliveryMethodSet();
      this._loadBopisSet();

      var oCartTable = this.byId("cartTable");
      if (oCartTable && !this._bSalesPersonDelegateAttached) {
        this._bSalesPersonDelegateAttached = true;
        oCartTable.addEventDelegate({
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

      var oWizard = this.byId("salesOrderWizard");
      if (oWizard) {
        oWizard.attachStepActivate(function (oEvt) {
          var oActivatedStep = oEvt && oEvt.getParameter && oEvt.getParameter("step");
          that._syncReviewCancelButton(oActivatedStep && oActivatedStep.getId && oActivatedStep.getId());
        });
        oWizard.addEventDelegate({
          onAfterRendering: function () {
            that._syncReviewCancelButton();
          }
        });
      }

      this._fnReviewCancelResize = function () {
        that._syncReviewCancelButton();
      };
      window.addEventListener("resize", this._fnReviewCancelResize);
    },

    onExit: function () {
      if (this._fnReviewCancelResize) {
        window.removeEventListener("resize", this._fnReviewCancelResize);
        this._fnReviewCancelResize = null;
      }
      if (this._oNextBtnMutationObserver) {
        this._oNextBtnMutationObserver.disconnect();
        this._oNextBtnMutationObserver = null;
      }
      if (this._oWizardInlineCancelHost && this._oWizardInlineCancelHost.parentNode) {
        this._oWizardInlineCancelHost.parentNode.removeChild(this._oWizardInlineCancelHost);
        this._oWizardInlineCancelHost = null;
      }
    },
    callDropDownsSet: function () {
      var userId = "259703";
      var bucode = "01001";
      var country = "ZA";
      var oCustManageModel = this._getCustomerManageODataModel();

      var sPath = "/DropDownsSet(userId='" + userId + "|" + bucode + "|" + country + "')";

      oCustManageModel.read(sPath, {
          success: function (oData) {
            function safeParseDropdown(val, bAddBlankFirst) {
              var aResult = [];
              if (!val) {
                return bAddBlankFirst ? [{ key: "", text: "" }] : [];
              }
              if (Array.isArray(val)) {
                aResult = val.slice();
              } else if (typeof val === "string") {
                var sTrimmed = val.trim();
                if (sTrimmed.startsWith("[") || sTrimmed.startsWith("{")) {
                  try {
                    var parsed = JSON.parse(sTrimmed);
                    aResult = Array.isArray(parsed) ? parsed : [];
                  } catch (e) {
                    aResult = [];
                  }
                } else {
                  aResult = sTrimmed.split("|").map(function (item) {
                    var aParts = item.split(":");
                    if (aParts.length > 1) {
                      return { key: aParts[0], text: aParts.slice(1).join(":") };
                    }
                    return { key: aParts[0], text: aParts[0] };
                  });
                }
              }
              if (bAddBlankFirst && !aResult.some(function (item) { return item.key === ""; })) {
                aResult.unshift({ key: "", text: "" });
              }
              return aResult;
            }

            var oDropdownData = {
              title: safeParseDropdown(oData.title, true),
              gender: safeParseDropdown(oData.gender, true),
              marstat: safeParseDropdown(oData.marstat, true),
              howMarried: safeParseDropdown(oData.howMarried, true),
              citizenship: safeParseDropdown(oData.citizenship, false),
              idType: safeParseDropdown(oData.idType, true),
              province: safeParseDropdown(oData.province, true),
              country: safeParseDropdown(oData.country, true),
              language: safeParseDropdown(oData.prefLang, true),
              prefCorrMethod: safeParseDropdown(oData.prefCorrMethod, true),
              stmtCorrMethod: safeParseDropdown(oData.stmtCorrMethod, true)
            };

            var oDropdownModel = new sap.ui.model.json.JSONModel(oDropdownData);

            this.getView().setModel(oDropdownModel, "dropdowns");

            // default citizenship = South Africa
            var oAppStateModel = this.getModel("appState");
            if (oAppStateModel && oAppStateModel.getProperty("/customer") && !oAppStateModel.getProperty("/customer/citizenship")) {
              oAppStateModel.setProperty("/customer/citizenship", "ZA");
            }
          }.bind(this),
          error: function (oError) {
            this._showBackendError(oError, this.getText("dropdownLoadErrorTitle"));
          }.bind(this)
      });
    },
    onAfterRendering: function () {
      this._renderDeliveryMethodAccordion();
      this._applyWizardNextButtonText();
    },

    // ========================================================
    // WIZARD NEXT-BUTTON LABELS
    // Key = id of the step that is currently active,
    // value = label of the standard wizard button that moves to the next step
    // ========================================================
    _mWizardNextButtonText: {
      stepCustomer: "wizardNextStep2",
      stepConsent: "wizardNextStep3",
      stepOrderType: "wizardNextStep4",
      stepProducts: "wizardNextStep5",
      stepDeliveryMethod: "wizardNextStep6",
      stepDelivery: "wizardNextStep7"
    },

    onWizardStepActivate: function (oEvent) {
      var oStep = oEvent && oEvent.getSource && oEvent.getSource();
      var sStepId = oStep && oStep.getId();
      var sLocalStepId = sStepId ? this.getView().getLocalId(sStepId) : "";
      if (sStepId && (sStepId.indexOf("stepProducts") !== -1 || sStepId.indexOf("stepOrderType") !== -1)) {
        this._syncTvLicenseState();
      }
      if (sLocalStepId === "stepDelivery") {
        this._loadPayeeSetByDocType();
        this._loadPartnerDropdowns();
        this._updateDeliveryStepValidation();
      }
      this._applyWizardNextButtonText(sStepId);
    },

    _applyWizardNextButtonText: function (sActiveStepId) {
      var that = this;
      var oWizard = this.byId("salesOrderWizard");
      if (!oWizard) {
        return;
      }

      // The wizard re-renders/updates its next button on step change & validation,
      // so the label and Cancel button placement are (re)applied after the current UI5 cycle has finished.
      setTimeout(function () {
        var sCurrent = sActiveStepId || oWizard.getCurrentStep();
        // map full control id back to local view id
        var oCurrentStep = sCurrent && sap.ui.getCore().byId(sCurrent);
        var sLocalId = oCurrentStep ? that.getView().getLocalId(oCurrentStep.getId()) : sCurrent;
        var sTextKey = that._mWizardNextButtonText[sLocalId];
        var sText = sTextKey ? that.getText(sTextKey) : "";

        var oNextBtn = oWizard._getNextButton && oWizard._getNextButton();
        that._sWizardNextText = sText || "";

        if (oNextBtn) {
          // keep the text and inline Cancel button synced even if the wizard resets or moves the button
          if (!that._bNextBtnDelegate) {
            that._bNextBtnDelegate = true;
            oNextBtn.addEventDelegate({
              onAfterRendering: function () {
                if (that._sWizardNextText && oNextBtn.getText() !== that._sWizardNextText) {
                  oNextBtn.setText(that._sWizardNextText);
                }
                that._attachNextBtnMutationObserver(oNextBtn);
                that._syncReviewCancelButton();
              }
            });
          }
          that._attachNextBtnMutationObserver(oNextBtn);
          if (sText) {
            oNextBtn.setText(sText);
          }
        }

        that._syncReviewCancelButton(sCurrent);
        setTimeout(function () {
          that._syncReviewCancelButton(sCurrent);
        }, 80);
      }, 0);
    },

    _attachNextBtnMutationObserver: function (oNextBtn) {
      var oDom = oNextBtn && oNextBtn.getDomRef && oNextBtn.getDomRef();
      if (!oDom || typeof MutationObserver !== "function") {
        return;
      }
      if (this._oObservedNextBtnDom === oDom && this._oNextBtnMutationObserver) {
        return;
      }
      if (this._oNextBtnMutationObserver) {
        this._oNextBtnMutationObserver.disconnect();
      }
      var that = this;
      this._oObservedNextBtnDom = oDom;
      this._oNextBtnMutationObserver = new MutationObserver(function () {
        that._syncReviewCancelButton();
      });
      this._oNextBtnMutationObserver.observe(oDom, {
        attributes: true,
        attributeFilter: ["class", "style"]
      });
    },

    _syncReviewCancelButton: function (sActiveStepId) {
      var oWizard = this.byId("salesOrderWizard");
      var oReviewStep = this.byId("stepReview");
      var oCancelWrap = this.byId("stepReviewCancelWrap");
      if (!oWizard || !oReviewStep) {
        return;
      }

      var sCurrentStepId = sActiveStepId || oWizard.getCurrentStep();
      var sReviewStepId = oReviewStep.getId();
      var bIsReviewActive = (sCurrentStepId === sReviewStepId || sCurrentStepId === "stepReview");

      var oNextBtn = oWizard._getNextButton && oWizard._getNextButton();
      var oNextBtnDom = oNextBtn && oNextBtn.getDomRef && oNextBtn.getDomRef();
      var oReviewStepDom = oReviewStep.getDomRef && oReviewStep.getDomRef();
      var bNextBtnVisible = !!(
        oNextBtn &&
        (!oNextBtn.getVisible || oNextBtn.getVisible()) &&
        oNextBtnDom &&
        !oNextBtnDom.classList.contains("sapMWizardNextButtonHidden") &&
        window.getComputedStyle(oNextBtnDom).display !== "none" &&
        window.getComputedStyle(oNextBtnDom).visibility !== "hidden"
      );
      var bShowCancel = !!(bIsReviewActive && bNextBtnVisible);
      var bNextInsideReview = !!(oReviewStepDom && oNextBtnDom && oReviewStepDom.contains(oNextBtnDom));

      // Case A: Newer SAPUI5 renders the Next/Finish button directly inside stepReview
      if (bNextInsideReview) {
        if (this._oWizardInlineCancelHost) {
          this._oWizardInlineCancelHost.style.display = "none";
        }
        if (oCancelWrap) {
          oCancelWrap.setVisible(bShowCancel);
        }
        return;
      }

      // Case B: Older/deployed FLP SAPUI5 renders the Next/Finish button outside stepReview (in .sapMWizard)
      if (oCancelWrap) {
        oCancelWrap.setVisible(false);
      }

      if (!bShowCancel || !oNextBtnDom || !oNextBtnDom.offsetParent) {
        if (this._oWizardInlineCancelHost) {
          this._oWizardInlineCancelHost.style.display = "none";
        }
        return;
      }

      if (!this._oWizardFooterCancelBtn) {
        this._oWizardFooterCancelBtn = new Button({
          text: this.getText("cancelBtn"),
          type: "Default",
          press: this.onCancelSalesOrderPress.bind(this)
        });
        this.getView().addDependent(this._oWizardFooterCancelBtn);
      } else {
        var sCancelText = this.getText("cancelBtn");
        if (this._oWizardFooterCancelBtn.getText() !== sCancelText) {
          this._oWizardFooterCancelBtn.setText(sCancelText);
        }
      }

      var oOffsetParent = oNextBtnDom.offsetParent;
      if (!this._oWizardInlineCancelHost) {
        this._oWizardInlineCancelHost = document.createElement("div");
        this._oWizardInlineCancelHost.className = "wizardInlineCancelHost";
      }
      if (this._oWizardInlineCancelHost.parentNode !== oOffsetParent) {
        oOffsetParent.appendChild(this._oWizardInlineCancelHost);
      }

      var nTop = oNextBtnDom.offsetTop;
      var nLeft = oNextBtnDom.offsetLeft + oNextBtnDom.offsetWidth + 8;
      var nHeight = oNextBtnDom.offsetHeight;
      this._oWizardInlineCancelHost.style.display = "inline-flex";
      this._oWizardInlineCancelHost.style.top = nTop + "px";
      this._oWizardInlineCancelHost.style.left = nLeft + "px";
      if (nHeight > 0) {
        this._oWizardInlineCancelHost.style.height = nHeight + "px";
      }

      var oBtnDom = this._oWizardFooterCancelBtn.getDomRef && this._oWizardFooterCancelBtn.getDomRef();
      if (!oBtnDom || !this._oWizardInlineCancelHost.contains(oBtnDom)) {
        this._oWizardFooterCancelBtn.placeAt(this._oWizardInlineCancelHost, "only");
      }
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

            that._bDeliveryMethodsLoaded = true;
            var oAppState = that.getModel("appState");
            if (oAppState) {
              oAppState.setProperty("/delivery/deliveryMethods", aMethods);

              if (aMethods.length > 0) {
                var sCurrentKey = String(oAppState.getProperty("/delivery/methodKey") || "").toUpperCase();
                var oActiveMethod = aMethods.find(function (m) {
                  return m.methodKey === sCurrentKey;
                });
                if (!oActiveMethod) {
                  oActiveMethod = aMethods[0];
                  oAppState.setProperty("/delivery/methodKey", oActiveMethod.methodKey);
                  oAppState.setProperty("/delivery/vsbed", oActiveMethod.vsbed);
                  oAppState.setProperty("/delivery/cndExpanded", oActiveMethod.methodKey === "CND");
                  oAppState.setProperty("/delivery/cncExpanded", oActiveMethod.methodKey === "CNC");
                  oAppState.setProperty("/delivery/cnpExpanded", oActiveMethod.methodKey === "CNP");
                }
                oAppState.setProperty("/delivery/methodTitle", oActiveMethod.title);
                oAppState.setProperty("/delivery/methodSubtitle", oActiveMethod.subtitle);
                oAppState.setProperty("/review/shippingDetails/deliveryMethod", oActiveMethod.title);
              }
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
      var oAccordion = this.byId("deliveryMethodsAccordionContainer");
      var oHolder = this.byId("deliveryDetailPanelsHolder");
      var oAppState = this.getModel("appState");
      if (!oAccordion || !oHolder || !oAppState) {
        return;
      }

      var that = this;
      var mPanels = {
        CND: this.byId("cndDeliveryDetailsPanel"),
        CNC: this.byId("cncStoreCollectionPanel"),
        CNP: this.byId("cnpPickupPointPanel")
      };

      // Move singleton detail panels back to the hidden holder before destroying card items
      Object.keys(mPanels).forEach(function (sKey) {
        var oPanel = mPanels[sKey];
        if (oPanel && oPanel.getParent() !== oHolder) {
          oHolder.addItem(oPanel);
        }
      });

      oAccordion.destroyItems();

      var aMethods = oAppState.getProperty("/delivery/deliveryMethods") || [];
      var mPlacedPanels = {};

      aMethods.forEach(function (oMethod) {
        var sMethodKey = String(oMethod.methodKey || "").toUpperCase();
        var oGroup = new VBox({ width: "100%" }).addStyleClass("deliveryOptionAccordionGroup");

        var fnSelect = function () {
          that._selectDeliveryMethod(oMethod);
        };

        var oCard = new VBox({
          tooltip: oMethod.tooltip || oMethod.title
        }).addStyleClass("deliveryHorizontalCard cursorPointer");

        oCard.addCustomData(new CustomData({
          key: "selected",
          writeToDom: true,
          value: {
            path: "appState>/delivery/methodKey",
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
              oDom.setAttribute("aria-checked", String(oAppState.getProperty("/delivery/methodKey") || "").toUpperCase() === sMethodKey ? "true" : "false");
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
            path: "appState>/delivery/methodKey",
            formatter: function (sActive) {
              return String(sActive || "").toUpperCase() === sMethodKey;
            }
          }
        }).addStyleClass("deliveryCheckedIcon");

        var oUncheckedRadio = new HBox({
          visible: {
            path: "appState>/delivery/methodKey",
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
              { path: "appState>/delivery/methodKey" },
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

    _selectDeliveryMethod: function (oMethod) {
      if (!oMethod) {
        return;
      }
      var sKey = String(oMethod.methodKey || "").toUpperCase();
      if (sKey === "CND") {
        this.onSelectDeliveryCND(oMethod);
      } else if (sKey === "CNC") {
        this.onSelectClickAndCollectCNC(oMethod);
      } else if (sKey === "CNP") {
        this.onSelectBopisCNP(oMethod);
      } else {
        var oAppState = this.getModel("appState");
        if (!oAppState) {
          return;
        }
        var sTitle = oMethod.title || sKey;
        oAppState.setProperty("/deliveryValidationPassed", false);
        oAppState.setProperty("/delivery/deliveryAddressUpdatePending", false);
        oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
        oAppState.setProperty("/delivery/methodKey", sKey);
        oAppState.setProperty("/delivery/vsbed", oMethod.vsbed || sKey);
        oAppState.setProperty("/delivery/cndExpanded", false);
        oAppState.setProperty("/delivery/cncExpanded", false);
        oAppState.setProperty("/delivery/cnpExpanded", false);
        oAppState.setProperty("/delivery/methodTitle", sTitle);
        oAppState.setProperty("/delivery/methodSubtitle", oMethod.subtitle || sTitle);
        oAppState.setProperty("/review/shippingDetails/deliveryMethod", sTitle);
        this.recalculateTotals();
        this.updateCartSourcingEvaluation();
        MessageToast.show(this.getText("deliveryMethodSelectedToast", [sTitle]));
      }
    },

    _setupDatePickerLimits: function () {
      var dToday = new Date();
      var dMinDate = new Date(1900, 0, 1);
      var dMaxDate = new Date(dToday.getFullYear() - 18, dToday.getMonth(), dToday.getDate());

      ["dpCompanyDob", "dpIndivDob"].forEach(function (sId) {
        var oDp = this.byId(sId);
        if (oDp) {
          if (oDp.setDisplayFormat) {
            oDp.setDisplayFormat("yyyy-MM-dd");
          }
          if (oDp.setValueFormat) {
            oDp.setValueFormat("yyyy-MM-dd");
          }
          if (oDp.setMinDate) {
            oDp.setMinDate(dMinDate);
          }
          if (oDp.setMaxDate) {
            oDp.setMaxDate(dMaxDate);
          }
          if (oDp.setInitialFocusedDateValue) {
            oDp.setInitialFocusedDateValue(dMaxDate);
          }
          if (oDp._oCalendar) {
            if (oDp._oCalendar.setMinDate) {
              oDp._oCalendar.setMinDate(dMinDate);
            }
            if (oDp._oCalendar.setMaxDate) {
              oDp._oCalendar.setMaxDate(dMaxDate);
            }
            if (!oDp.getDateValue() && oDp._oCalendar.focusDate) {
              oDp._oCalendar.focusDate(dMaxDate);
            }
          }
        }
      }, this);
    },

    // ========================================================
    // STEP 1: CUSTOMER LOOKUP & CAPTURE (ZCUSTOMER_OVERVIEW_SRV)
    // ========================================================
    _getCustomerOverviewODataModel: function () {
      var oModel = this.getView().getModel("ZCUSTOMER_OVERVIEW_SRV") ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZCUSTOMER_OVERVIEW_SRV")) ||
                   this.getView().getModel("customerOverviewOData") ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("customerOverviewOData")) ||
                   sap.ui.getCore().getModel("ZCUSTOMER_OVERVIEW_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZCUSTOMER_OVERVIEW_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        this.getView().setModel(oModel, "ZCUSTOMER_OVERVIEW_SRV");
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZCUSTOMER_OVERVIEW_SRV");
        }
      }
      return oModel;
    },

    onSearchCustomerClick: function () {
      var oWizardModel = this.getView().getModel("wizardModel");
      var oCriteria = oWizardModel.getProperty("/searchCriteria") || {};
      var sName = (oCriteria.customerName || "").trim();
      var sMobile = (oCriteria.mobile || "").trim();
      var sEmail = (oCriteria.email || "").trim();
      var sCustNum = (oCriteria.customerNumber || "").trim();
      var sIdNum = (oCriteria.idNumber || "").trim();
      var sAccountNum = (oCriteria.orderOrAccountNo || "").trim();
      var sDealNum = (oCriteria.dealNumber || "").trim();
      var sPlusMore = (oCriteria.plusMoreNumber || "").trim();

      this.getModel("appState").setProperty("/searchFilterValue", sName || sCustNum);

      // Build OData filters for ZCUSTOMER_OVERVIEW_SRV CustomerSet using FilterOperator.EQ
      // When searching by PlusMore, filter with LoyaltyNumber field only; otherwise default Country eq 'ZA'
      var aODataFilters = [];
      if (sPlusMore) {
        aODataFilters.push(new Filter("LoyaltyNumber", FilterOperator.EQ, sPlusMore));
      } else {
        aODataFilters.push(new Filter("Country", FilterOperator.EQ, "ZA"));
        if (sName) {
          aODataFilters.push(new Filter("CustomerName", FilterOperator.EQ, sName));
        }
        if (sCustNum) {
          aODataFilters.push(new Filter("BpId", FilterOperator.EQ, sCustNum));
        }
        if (sIdNum) {
          aODataFilters.push(new Filter("IdNo", FilterOperator.EQ, sIdNum));
        }
        if (sMobile) {
          aODataFilters.push(new Filter("cellno", FilterOperator.EQ, sMobile));
        }
        if (sEmail) {
          aODataFilters.push(new Filter("Email", FilterOperator.EQ, sEmail));
        }
        if (sAccountNum) {
          aODataFilters.push(new Filter("accountNumber", FilterOperator.EQ, sAccountNum));
        }
      }

      var that = this;
      var oCustomerModel = this._getCustomerOverviewODataModel();
      sap.ui.core.BusyIndicator.show(0);

      // Query CustomerSet from ZCUSTOMER_OVERVIEW_SRV
      oCustomerModel.read("/CustomerSet", {
        filters: aODataFilters,
        success: function (oData) {
          sap.ui.core.BusyIndicator.hide();
          var aResults = (oData && oData.results) ? oData.results : [];
          var aNormalized = that._normalizeCustomerRecords(aResults);

          var oCustomersModel = that.getModel("customers") ||
                                (that.getOwnerComponent() && that.getOwnerComponent().getModel("customers")) ||
                                that.getView().getModel("customers");
          if (oCustomersModel) {
            oCustomersModel.setData(aNormalized);
            oCustomersModel.setProperty("/results", aNormalized);
            oCustomersModel.refresh(true);
          }

          that._openSearchResultsDialog(sName, sMobile, sEmail, sCustNum, sIdNum);
        },
        error: function (oError) {
          sap.ui.core.BusyIndicator.hide();
          that._showBackendError(oError, that.getText("customerSearchErrorTitle"));
        }
      });
    },

    _normalizeCustomerRecords: function (aResults) {
      if (!Array.isArray(aResults)) return [];
      var that = this;
      return aResults.map(function (item) {
        var sBp = item.BpId || item.bpNumber || "";
        var sFullName = item.CustomerName || item.name || ((item.fname || item.firstName || "") + " " + (item.sname || item.lastName || "")).trim();
        var sPhone = item.cellno || item.Telephone || item.telephone || "";
        var sEmail = item.Email || item.email || "";
        var sType = item.coName ? "Company" : (item.EmpType || item.type);

        var oAddr = item.address;
        if (!oAddr || !oAddr.street) {
          oAddr = {
            street: item.Street || "",
            city: item.City || "",
            suburb: item.suburb || "",
            region: item.province || "",
            postalCode: item.PostalCode || "",
            country: item.Country || "ZA",
            formatted: [item.Street, item.suburb, item.City, item.province, item.PostalCode].filter(Boolean).join(", "),
            type: that.getText("defaultBillingAddrType"),
            status: "EXISTING",
            statusText: "EXISTING",
            statusState: "Success"
          };
        }

        var sLoyaltyNumber = item.LoyaltyNumber || item.loyaltyNumber || item.plusMoreNumber || "";

        return Object.assign({}, item, {
          BpId: sBp,
          bpNumber: sBp,
          CustomerName: sFullName,
          name: sFullName,
          fname: item.fname || item.firstName || "",
          firstName: item.fname || item.firstName || "",
          sname: item.sname || item.lastName || "",
          lastName: item.sname || item.lastName || "",
          title: item.title || "Mr",
          IdNo: item.IdNo || item.idPassport || "",
          idPassport: item.IdNo || item.idPassport || "",
          idType: item.idType || "SA ID",
          cellno: sPhone,
          Telephone: sPhone,
          telephone: sPhone,
          Email: sEmail,
          email: sEmail,
          EmpType: item.EmpType || sType,
          type: sType,
          companyName: item.coName || item.companyName || "",
          coName: item.coName || item.companyName || "",
          regNo: item.coRegNumber || item.regNo || "",
          coRegNumber: item.coRegNumber || item.regNo || "",
          vatNo: item.vatNumber || item.vatNo || "",
          vatNumber: item.vatNumber || item.vatNo || "",
          accountNumber: item.accountNumber || ("ACC-" + sBp),
          LoyaltyNumber: sLoyaltyNumber,
          loyaltyNumber: sLoyaltyNumber,
          plusMoreNumber: sLoyaltyNumber,
          salesOrg: item.SalesOrganization || item.salesOrganization || item.salesorgnization || item.SalesOrg || item.salesOrg || item.vkorg,
          distChannel: item.DistributionChannel || item.distributionChannel || item.distChannel || item.vtweg || item.VTWEG,
          address: oAddr
        });
      });
    },

    _openSearchResultsDialog: function (sName, sMobile, sEmail, sCustNum, sIdNum) {
      var oView = this.getView();
      var that = this;

      if (!this._pResultsDialog) {
        this._pResultsDialog = Fragment.load({
          id: oView.getId(),
          name: "sap.ui.salesorder.store.view.fragments.CustomerSearchResultsDialog",
          controller: this
        }).then(function (oDialog) {
          oView.addDependent(oDialog);
          return oDialog;
        }).catch(function (err) {
          that._pResultsDialog = null;
          console.error("Error loading CustomerSearchResultsDialog fragment:", err);
          MessageToast.show(that.getText("customerSearchLoadErrorToast"));
          throw err;
        });
      }

      this._pResultsDialog.then(function (oDialog) {
        var oTable = oView.byId("customerResultsTable") ||
                     Fragment.byId(oView.getId(), "customerResultsTable") ||
                     (oDialog.getContent && oDialog.getContent()[0]);

        if (oTable) {
          var oBinding = oTable.getBinding("items");
          if (oBinding) {
            oBinding.filter([]);
          }
          var aItems = oTable.getItems ? oTable.getItems() : [];
          if (aItems.length > 0) {
            var oFirst = aItems[0];
            if (oTable.setSelectedItem) {
              oTable.setSelectedItem(oFirst);
            }
            that._selectedCustomerContext = oFirst.getBindingContext("customers");
          } else {
            that._selectedCustomerContext = null;
          }
        }

        // Clear local dialog search field value on open so user sees all results
        var oSearchField = oView.byId("customerSearchField") ||
                           Fragment.byId(oView.getId(), "customerSearchField");
        if (oSearchField && oSearchField.setValue) {
          oSearchField.setValue("");
        }

        oDialog.open();
      }).catch(function (err) {
        that._pResultsDialog = null;
        console.error("Failed to open customer search results dialog:", err);
      });
    },

    onSelectCustomerRow: function (oEvent) {
      var oListItem = oEvent.getParameter("listItem");
      this._selectedCustomerContext = oListItem.getBindingContext("customers");
    },

    onLiveSearchDialog: function (oEvent) {
      var sValue = "";
      if (oEvent) {
        if (typeof oEvent.getParameter === "function") {
          sValue = oEvent.getParameter("newValue");
          if (sValue === undefined || sValue === null) {
            sValue = oEvent.getParameter("query");
          }
        }
        if ((sValue === undefined || sValue === null || sValue === "") && oEvent.getSource) {
          var oSrc = oEvent.getSource();
          if (oSrc && typeof oSrc.getValue === "function") {
            sValue = oSrc.getValue();
          }
        }
      }
      sValue = (sValue || "").trim();

      var oView = this.getView();
      var oTable = oView.byId("customerResultsTable") ||
                   (this.byId && this.byId("customerResultsTable")) ||
                   Fragment.byId(oView.getId(), "customerResultsTable");

      if (!oTable && oEvent && oEvent.getSource) {
        var oCtrl = oEvent.getSource();
        while (oCtrl && !oTable) {
          if (oCtrl.getContent && typeof oCtrl.getContent === "function") {
            var aContent = oCtrl.getContent();
            if (Array.isArray(aContent)) {
              oTable = aContent.find(function (c) {
                return (c.getId && c.getId().indexOf("customerResultsTable") !== -1) || (c.isA && c.isA("sap.m.Table"));
              }) || aContent[0];
            }
          }
          oCtrl = oCtrl.getParent ? oCtrl.getParent() : null;
        }
      }

      if (!oTable) {
        return;
      }
      var oBinding = oTable.getBinding("items");
      if (!oBinding) {
        return;
      }

      var that = this;
      if (sValue) {
        var aFilters = [
          new Filter({ path: "CustomerName", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "name", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "fname", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "sname", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "firstName", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "lastName", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "BpId", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "bpNumber", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "cellno", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "Telephone", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "telephone", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "Email", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "email", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "EmpType", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "type", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "coName", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "companyName", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "IdNo", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "idPassport", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "accountNumber", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "LoyaltyNumber", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false }),
          new Filter({ path: "plusMoreNumber", operator: FilterOperator.Contains, value1: sValue, caseSensitive: false, bCaseSensitive: false })
        ];
        oBinding.filter(new Filter({ filters: aFilters, and: false }));
      } else {
        oBinding.filter([]);
      }

      // Re-evaluate selected item after filtering
      setTimeout(function () {
        if (oTable && oTable.getItems) {
          var aItems = oTable.getItems();
          if (aItems.length > 0) {
            if (oTable.setSelectedItem) {
              oTable.setSelectedItem(aItems[0]);
            }
            that._selectedCustomerContext = aItems[0].getBindingContext("customers");
          } else {
            that._selectedCustomerContext = null;
          }
        }
      }, 50);
    },

    onConfirmCustomerSelection: function () {
      var oView = this.getView();
      var oTable = oView.byId("customerResultsTable") ||
                   (this.byId && this.byId("customerResultsTable")) ||
                   Fragment.byId(oView.getId(), "customerResultsTable");
      if (oTable && oTable.getSelectedItem && oTable.getSelectedItem()) {
        this._selectedCustomerContext = oTable.getSelectedItem().getBindingContext("customers");
      } else if (!this._selectedCustomerContext && oTable && oTable.getItems) {
        var aItems = oTable.getItems();
        if (aItems.length > 0) {
          var oSelected = aItems[0];
          this._selectedCustomerContext = oSelected.getBindingContext("customers");
        }
      }

      if (this._selectedCustomerContext) {
        var oCustomerData = JSON.parse(JSON.stringify(this._selectedCustomerContext.getObject()));
        var sSelectedBp = String(oCustomerData.bpNumber || oCustomerData.BpId || "").trim();
        oCustomerData.selectedBpNumber = sSelectedBp;
        oCustomerData.selectedCustomerName = String(oCustomerData.name || oCustomerData.CustomerName || "").trim();
        oCustomerData.addressUpdated = false;
        var oAppState = this.getModel("appState");
        oAppState.setProperty("/customer", oCustomerData);
        oAppState.setProperty("/orderHeader/soldToParty", oCustomerData.bpNumber + " - " + oCustomerData.name);
        oAppState.setProperty("/orderHeader/shipToParty", oCustomerData.bpNumber + " - " + oCustomerData.name);
        oAppState.setProperty("/delivery/address", oCustomerData.address);
        oAppState.setProperty("/delivery/deliveryAddress", null);
        oAppState.setProperty("/delivery/differentAddress", null);
        oAppState.setProperty("/delivery/deliveryAddressUpdated", false);
        oAppState.setProperty("/delivery/deliveryAddressUpdatePending", false);
        oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
        oAppState.setProperty("/delivery/deliveryAddressCustomerTitle", "");
        oAppState.setProperty("/delivery/deliveryAddressCustomerName", "");
        oAppState.setProperty("/delivery/addressCreatedCustomerNo", "");
        oAppState.setProperty("/delivery/shipTo", "");
        oAppState.setProperty("/delivery/shipToOptions", []);
        oAppState.setProperty("/delivery/userSelectedShipTo", false);
        oAppState.setProperty("/delivery/shipToLocked", false);
        oAppState.setProperty("/delivery/deliveryAddressCapturedViaDialog", false);
        this._clearAddressNameTitleValueStates("selectUpdateDelAddrTitle", "inputUpdateDelAddrName");
        if (oAppState.getProperty("/orderHeader/orderType")) {
          this._loadPayeeSetByDocType();
        } else {
          this._applyDefaultCustomerPayee();
        }
        this._loadPartnerDropdowns();
        MessageToast.show(this.getText("customerSelectedToast", [oCustomerData.name, oCustomerData.bpNumber]));
      }

      this.onCloseSearchResultsDialog();
      var oWizardModel = this.getView().getModel("wizardModel");
      oWizardModel.setProperty("/showNewCustomerCapture", false);
      oWizardModel.setProperty("/isCreatingNewCustomer", false);
      oWizardModel.setProperty("/isNewlyCreatedCustomer", false);
      oWizardModel.setProperty("/customerSelected", true);
      oWizardModel.setProperty("/addressValidated", false); // Address must be validated/selected first!
      oWizardModel.setProperty("/showUpdateCustomerAddress", false);
      oWizardModel.setProperty("/customerAddressUpdateError", "");
      oWizardModel.setProperty("/searchPanelExpanded", false);

      var oStepCustomer = this.byId("stepCustomer");
      if (oStepCustomer) {
        oStepCustomer.setValidated(false); // Step 1 is not validated until address is validated
      }
      var oWizard = this.byId("salesOrderWizard");
      if (oWizard && oStepCustomer) {
        oWizard.goToStep(oStepCustomer);
      }
    },

    onCustomerNotFound: function () {
      this.onCloseSearchResultsDialog();
      this.onShowCustomerNotFoundCapture();
    },

    onCloseSearchResultsDialog: function () {
      if (this._pResultsDialog) {
        this._pResultsDialog.then(function (oDialog) {
          oDialog.close();
        });
      }
    },

    onClearSearchCriteria: function () {
      this.getView().getModel("wizardModel").setProperty("/searchCriteria", {
        customerName: "",
        mobile: "",
        email: "",
        customerNumber: "",
        idNumber: "",
        orderOrAccountNo: "",
        dealNumber: "",
        plusMoreNumber: ""
      });
    },

    onShowCustomerNotFoundCapture: function () {
      var oWizardModel = this.getView().getModel("wizardModel");
      oWizardModel.setProperty("/isCreatingNewCustomer", true);
      oWizardModel.setProperty("/customerSelected", false);
      oWizardModel.setProperty("/addressValidated", false);
      oWizardModel.setProperty("/showUpdateCustomerAddress", false);
      oWizardModel.setProperty("/customerAddressUpdateError", "");
      oWizardModel.setProperty("/isNewlyCreatedCustomer", false);
      oWizardModel.setProperty("/showNewCustomerCapture", false);

      var oAppState = this.getModel("appState");
      var oCriteria = oWizardModel.getProperty("/searchCriteria") || {};
      var sCriteriaName = (oCriteria.customerName || "").trim();
      var aNames = sCriteriaName.split(" ");
      var sFirst = aNames[0] || "";
      var sLast = aNames.slice(1).join(" ") || "";

      var oDraft = {
        bpNumber: "",
        name: sCriteriaName || "",
        firstName: sFirst,
        lastName: sLast,
        title: "Mr.",
        telephone: oCriteria.mobile || "",
        email: oCriteria.email || "",
        type: "Individual",
        dateOfBirth: "",
        gender: "Male",
        citizenship: "ZA",
        idType: "SA ID Number",
        idPassport: oCriteria.idNumber || "",
        companyName: sCriteriaName || "",
        regNo: "",
        vatNo: "",
        authRepTitle: "Mr.",
        authRepFirstName: sFirst,
        authRepSurname: sLast,
        contactPerson: sCriteriaName || "",
        language: "En",
        LoyaltyNumber: "",
        plusMoreNumber: "",
        salesOrg: "",
        distChannel: "10",
        division: "00",
        address: {
          street: "",
          city: "",
          postalCode: "",
          region: "",
          country: "ZA",
          formatted: "",
          type: this.getText("defaultBillingAddrType"),
          status: "",
          statusState: "None"
        }
      };

      oAppState.setProperty("/customer", oDraft);
      this._setupDatePickerLimits();

      var oStepCustomer = this.byId("stepCustomer");
      if (oStepCustomer) {
        oStepCustomer.setValidated(false);
      }
      MessageToast.show(this.getText("enterBasicDetailsValidateAddressToast"));
    },

    onCancelNewCustomer: function () {
      var oWizardModel = this.getView().getModel("wizardModel");
      oWizardModel.setProperty("/showNewCustomerCapture", false);
      oWizardModel.setProperty("/isCreatingNewCustomer", false);
      oWizardModel.setProperty("/customerSelected", false);
      oWizardModel.setProperty("/addressValidated", false);
      oWizardModel.setProperty("/isNewlyCreatedCustomer", false);

      var oStepCustomer = this.byId("stepCustomer");
      if (oStepCustomer) {
        oStepCustomer.setValidated(false);
      }
      MessageToast.show(this.getText("cancelledNewCustomerToast"));
    },

    onSelectEntityTypeIndividual: function () {
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/customer/type", "Individual");
      this._setupDatePickerLimits();
      this._clearAllBasicDetailsControlStates();
      this.onUpdateCustomerName();
    },

    onSelectEntityTypeCompany: function () {
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/customer/type", "Company");
      this._setupDatePickerLimits();
      this._clearAllBasicDetailsControlStates();
      this.onUpdateCustomerName();
    },

    onNameLiveChange: function (oEvent) {
      var oSource = oEvent.getSource();
      var sVal = oEvent.getParameter("value") || "";
      var sClean = sVal.replace(/[^a-zA-Z\s.'-]/g, "");
      if (sVal !== sClean) {
        oSource.setValue(sClean);
      }
      var oBinding = oSource.getBinding("value");
      if (oBinding) {
        oBinding.setValue(sClean);
      }
      this.onUpdateCustomerName();
      if (oSource.getValueState && oSource.getValueState() === "Error") {
        this._validateBasicDetailsForm(true);
      }
    },

    onMobileLiveChange: function (oEvent) {
      var oSource = oEvent.getSource();
      var sVal = oEvent.getParameter("value") || "";
      var sClean = sVal.replace(/[^\d]/g, "").slice(0, 10);
      if (sVal !== sClean) {
        oSource.setValue(sClean);
      }
      var oBinding = oSource.getBinding("value");
      if (oBinding) {
        oBinding.setValue(sClean);
      }
      if (oSource.getValueState && oSource.getValueState() === "Error") {
        this._validateBasicDetailsForm(true);
      }
    },

    _isSaIdType: function (sIdType) {
      return BasicDetailsValidation.isSaIdType(sIdType);
    },

    idVerification: function (sIdNo) {
      return BasicDetailsValidation.verifySaId(sIdNo);
    },

    _getCustomerFormControls: function () {
      var oAppState = this.getModel("appState");
      var sType = oAppState ? (oAppState.getProperty("/customer/type") || "") : "";
      var bIsCompany = sType === "Company";
      return {
        isCompany: bIsCompany,
        idType: this.byId(bIsCompany ? "selectCompanyIdType" : "selectIndivIdType"),
        idNumber: this.byId(bIsCompany ? "inputCompanyIdNo" : "inputIndivIdNo"),
        dob: this.byId(bIsCompany ? "dpCompanyDob" : "dpIndivDob"),
        gender: this.byId(bIsCompany ? "selectCompanyGender" : "selectIndivGender"),
        title: bIsCompany ? null : this.byId("selectIndivTitle")
      };
    },

    handleIdValidate: function (sSection, sTrigger) {
      var oAppState = this.getModel("appState");
      if (!oAppState || sSection !== "main") {
        return true;
      }
      var oCtrls = this._getCustomerFormControls();
      var oIdTypeCtrl = oCtrls.idType;
      var oIdNoCtrl = oCtrls.idNumber;
      var oDobCtrl = oCtrls.dob;

      var sIdType = String(
        oAppState.getProperty("/customer/idType") ||
        (oIdTypeCtrl && oIdTypeCtrl.getSelectedKey ? oIdTypeCtrl.getSelectedKey() : "")
      ).trim();
      var sIdNo = String(
        (oIdNoCtrl && oIdNoCtrl.getValue ? oIdNoCtrl.getValue() : "") ||
        oAppState.getProperty("/customer/idPassport") || ""
      ).trim();

      var bIsSaId = this._isSaIdType(sIdType);
      if (bIsSaId) {
        var sDigits = sIdNo.replace(/[^0-9]+/g, "");
        if (sDigits !== sIdNo) {
          sIdNo = sDigits;
          oAppState.setProperty("/customer/idPassport", sIdNo);
          if (oIdNoCtrl && oIdNoCtrl.setValue) {
            oIdNoCtrl.setValue(sIdNo);
          }
        }
      } else {
        if (oDobCtrl && oDobCtrl.setEditable) {
          oDobCtrl.setEditable(true);
          oDobCtrl.setEnabled(true);
          oDobCtrl.setVisible(true);
        }
        return true;
      }

      var bInvalid = true;
      if (sIdNo.length >= 13) {
        if (oIdNoCtrl && oIdNoCtrl.setValueState) {
          oIdNoCtrl.setValueState("None");
          oIdNoCtrl.setValueStateText("");
        }
        if (sIdNo.length > 13) {
          bInvalid = true;
          if (this._sLastInvalidSaIdAlerted !== sIdNo || sTrigger === "idChng") {
            this._sLastInvalidSaIdAlerted = sIdNo;
            MessageBox.alert(this.getText("invalidSaIdMessage"), {
              title: this.getText("invalidSaIdTitle")
            });
          }
        } else {
          var sYY = sIdNo.substring(0, 2);
          var sMM = sIdNo.substring(2, 4);
          var sDD = sIdNo.substring(4, 6);
          var nCurrentYY = parseInt(String(new Date().getFullYear()).substring(2, 4), 10);
          var sYearPrefix = parseInt(sYY, 10) <= nCurrentYY ? "20" : "19";
          var nFullYear = parseInt(sYearPrefix + sYY, 10);
          var nMM = parseInt(sMM, 10);
          var nDD = parseInt(sDD, 10);
          var dDob = new Date(nFullYear, nMM - 1, nDD);
          var bValidDate = (
            dDob instanceof Date &&
            !isNaN(dDob.getTime()) &&
            dDob.getFullYear() === nFullYear &&
            dDob.getMonth() === (nMM - 1) &&
            dDob.getDate() === nDD
          );

          if (bValidDate) {
            var sDob = sYearPrefix + sYY + "-" + sMM + "-" + sDD;
            oAppState.setProperty("/customer/dateOfBirth", sDob);
            if (oDobCtrl) {
              if (oDobCtrl.setDateValue) {
                oDobCtrl.setDateValue(dDob);
              }
              if (oDobCtrl.setEditable) {
                oDobCtrl.setEditable(false);
              }
              if (oDobCtrl.setValueState) {
                oDobCtrl.setValueState("None");
                oDobCtrl.setValueStateText("");
              }
            }
          } else if (oDobCtrl && oDobCtrl.setEditable) {
            oDobCtrl.setEditable(true);
            oDobCtrl.setVisible(true);
            oDobCtrl.setEnabled(true);
          }

          if (!this.idVerification(sIdNo)) {
            bInvalid = true;
            if (this._sLastInvalidSaIdAlerted !== sIdNo) {
              this._sLastInvalidSaIdAlerted = sIdNo;
              MessageBox.alert(this.getText("invalidSaIdMessage"), {
                title: this.getText("invalidSaIdTitle")
              });
            }
          } else {
            bInvalid = false;
            this._sLastInvalidSaIdAlerted = "";
          }
        }
      } else if (sTrigger === "idChng" && sIdNo.length > 0) {
        if (!this.idVerification(sIdNo)) {
          bInvalid = true;
          if (this._sLastInvalidSaIdAlerted !== sIdNo) {
            this._sLastInvalidSaIdAlerted = sIdNo;
            MessageBox.alert(this.getText("invalidSaIdMessage"), {
              title: this.getText("invalidSaIdTitle")
            });
          }
        } else {
          bInvalid = false;
          this._sLastInvalidSaIdAlerted = "";
        }
      }

      if (bInvalid && sIdNo.length > 0) {
        if (oIdNoCtrl && oIdNoCtrl.setValueState) {
          oIdNoCtrl.setValueState("Error");
          oIdNoCtrl.setValueStateText(this.getText("invalidSaIdMessage"));
        }
        return false;
      }

      if (!bInvalid) {
        if (oIdNoCtrl && oIdNoCtrl.setValueState) {
          oIdNoCtrl.setValueState("None");
          oIdNoCtrl.setValueStateText("");
        }
        this._matchIdNoTitleGender();
        return true;
      }

      return true;
    },

    _matchIdNoTitleGender: function () {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return true;
      }
      var oCtrls = this._getCustomerFormControls();
      var sIdType = String(
        (oCtrls.idType && oCtrls.idType.getSelectedKey ? oCtrls.idType.getSelectedKey() : "") ||
        oAppState.getProperty("/customer/idType") || ""
      ).trim();
      var sIdNo = String(
        (oCtrls.idNumber && oCtrls.idNumber.getValue ? oCtrls.idNumber.getValue() : "") ||
        oAppState.getProperty("/customer/idPassport") || ""
      ).trim();
      var sGender = String(
        (oCtrls.gender && oCtrls.gender.getSelectedKey ? oCtrls.gender.getSelectedKey() : "") ||
        oAppState.getProperty("/customer/gender") || ""
      ).trim();
      var sTitle = oCtrls.title
        ? String((oCtrls.title.getSelectedKey ? oCtrls.title.getSelectedKey() : "") || oAppState.getProperty("/customer/title") || "").trim()
        : "";
      var oTitleItem = (oCtrls.title && oCtrls.title.getSelectedItem) ? oCtrls.title.getSelectedItem() : null;
      var sTitleText = oTitleItem ? oTitleItem.getText() : "";

      var sMismatchKey = BasicDetailsValidation.matchIdTitleGender(sIdType, sIdNo, sGender, sTitle, sTitleText);
      if (sMismatchKey) {
        var sMsg = "";
        switch (sMismatchKey) {
          case "idGender":
            sMsg = this.getText("idGenderMismatchMessage");
            break;
          case "idTitleGender":
            sMsg = this.getText("idTitleGenderMismatchMessage");
            break;
          case "titleGender":
            sMsg = this.getText("titleGenderMismatchMessage");
            break;
        }
        if (sMsg) {
          MessageBox.show(sMsg, {
            title: this.getText("titleGenderMismatchTitle")
          });
        }
        return false;
      }
      return true;
    },

    onIdTypeChange: function (oEvent) {
      this.onFieldChange(oEvent);
      var oAppState = this.getModel("appState");
      var sIdType = oAppState ? String(oAppState.getProperty("/customer/idType") || "").trim() : "";
      var oCtrls = this._getCustomerFormControls();
      this._sLastInvalidSaIdAlerted = "";

      if (this._isSaIdType(sIdType)) {
        if (oCtrls.idNumber && oCtrls.idNumber.getValue && oCtrls.idNumber.getValue()) {
          this.handleIdValidate("main", "idChng");
        }
      } else if (oCtrls.dob && oCtrls.dob.setEditable) {
        oCtrls.dob.setEditable(true);
        oCtrls.dob.setEnabled(true);
        oCtrls.dob.setVisible(true);
      }
    },

    onIdNoLiveChange: function (oEvent) {
      var oSource = oEvent.getSource();
      var sVal = oEvent.getParameter("value") || "";
      var oAppState = this.getModel("appState");
      var sIdType = oAppState ? (oAppState.getProperty("/customer/idType") || "SA ID Number") : "SA ID Number";

      var sClean = sVal;
      var bIsSaId = this._isSaIdType(sIdType);
      if (bIsSaId) {
        sClean = sVal.replace(/[^0-9]+/g, "").slice(0, 13);
      } else if (sIdType === "Passport" || sIdType === "ZPASS" || sIdType === "02") {
        sClean = sVal.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 12);
      } else {
        sClean = sVal.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 20);
      }

      if (sVal !== sClean) {
        oSource.setValue(sClean);
      }
      var oBinding = oSource.getBinding("value");
      if (oBinding) {
        oBinding.setValue(sClean);
      }
      if (bIsSaId) {
        if (sClean.length < 13) {
          this._sLastInvalidSaIdAlerted = "";
          var oCtrls = this._getCustomerFormControls();
          if (oCtrls.dob && oCtrls.dob.setEditable && !oCtrls.dob.getEditable()) {
            oCtrls.dob.setEditable(true);
          }
        } else {
          this.handleIdValidate("main", "idLive");
          return;
        }
      }
      if (oSource.getValueState && oSource.getValueState() === "Error") {
        this._validateBasicDetailsForm(true);
      }
    },

    onIdNoChange: function (oEvent) {
      this.onFieldChange(oEvent);
      var oAppState = this.getModel("appState");
      var sIdType = oAppState ? String(oAppState.getProperty("/customer/idType") || "").trim() : "";
      if (this._isSaIdType(sIdType)) {
        this.handleIdValidate("main", "idChng");
      }
    },

    onGenderChange: function (oEvent) {
      this.onFieldChange(oEvent);
      this._matchIdNoTitleGender();
    },

    onDobChange: function (oEvent) {
      var oDP = oEvent.getSource();
      var sVal = oEvent.getParameter("value");
      if (sVal === undefined || sVal === null) {
        sVal = (oDP && oDP.getValue) ? oDP.getValue() : "";
      }
      var bValid = oEvent.getParameter("valid");
      if (bValid !== false && oDP && oDP.getDateValue) {
        var dPicked = oDP.getDateValue();
        if (dPicked instanceof Date && !isNaN(dPicked.getTime())) {
          var nM = dPicked.getMonth() + 1;
          var nD = dPicked.getDate();
          sVal = dPicked.getFullYear() + "-" + (nM < 10 ? "0" + nM : String(nM)) + "-" + (nD < 10 ? "0" + nD : String(nD));
        }
      }
      var oAppState = this.getModel("appState");
      if (oAppState) {
        oAppState.setProperty("/customer/dateOfBirth", sVal || "");
      }
      if (oDP && oDP.getValueState && oDP.getValueState() === "Error") {
        this._validateBasicDetailsForm(true);
      }
    },

    // Title -> Gender auto-selection (gender keys: "1" = Female, "2" = Male)
    onTitleChange: function (oEvent) {
      this.onFieldChange(oEvent);
      var oSelect = oEvent.getSource();
      var sTitleKey = oSelect.getSelectedKey ? String(oSelect.getSelectedKey() || "").trim() : "";
      var oItem = oSelect.getSelectedItem && oSelect.getSelectedItem();
      var sTitle = (oItem ? oItem.getText() : "").toLowerCase().replace(/[.\s]/g, "");
      var sGender = "";
      if (sTitleKey === "0002" || sTitle === "mr") {
        sGender = "2";
      } else if (sTitleKey === "0001" || sTitleKey === "Z011" || sTitleKey === "Z012" || ["mrs", "miss", "ms"].indexOf(sTitle) > -1) {
        sGender = "1";
      }
      var oAppState = this.getModel("appState");
      if (sGender && oAppState) {
        oAppState.setProperty("/customer/gender", sGender);
      }
      ["selectIndivGender", "selectCompanyGender", "selectIndivTitle", "selectCompanyTitle"].forEach(function (sId) {
        var oCtrl = this.byId(sId);
        if (oCtrl && oCtrl.setValueState) {
          oCtrl.setValueState("None");
          oCtrl.setValueStateText("");
        }
      }, this);
      this._matchIdNoTitleGender();
    },

    onFieldChange: function (oEvent) {
      if (oEvent && oEvent.getSource) {
        var oSource = oEvent.getSource();
        var oBinding = oSource.getBinding && (oSource.getBinding("value") || oSource.getBinding("selectedKey"));
        if (oBinding && oSource.getValue) {
          oBinding.setValue(oSource.getValue());
        }
        if (oSource.getValueState && oSource.getValueState() === "Error") {
          this._validateBasicDetailsForm(true);
        }
      }
    },

    _clearAllBasicDetailsControlStates: function () {
      var aControlIds = [
        "inputCompanyRegName", "inputCompanyRegNo", "inputVatNumber", "dpCompanyDob", "selectCompanyGender",
        "inputCompanyMobile", "selectCompanyTitle", "inputCompanyFirstName", "inputCompanySurname",
        "selectCompanyIdType", "inputCompanyIdNo", "inputCompanyEmail",
        "selectIndivTitle", "inputIndivFirstName", "inputIndivSurname", "dpIndivDob",
        "selectIndivGender", "selectIndivIdType", "inputIndivIdNo", "inputIndivMobile", "inputIndivEmail"
      ];
      var that = this;
      aControlIds.forEach(function (sId) {
        var oCtrl = that.byId(sId);
        if (oCtrl && oCtrl.setValueState) {
          oCtrl.setValueState("None");
          oCtrl.setValueStateText("");
        }
      });
    },

    _validateBasicDetailsForm: function (bSilent) {
      var oAppState = this.getModel("appState");
      var oCustomer = oAppState ? oAppState.getProperty("/customer") : {};
      oCustomer = oCustomer || {};
      var sEntityType = oCustomer.type || "";

      this._clearAllBasicDetailsControlStates();
      this._setupDatePickerLimits();

      var oDpComp = this.byId("dpCompanyDob");
      var oDpInd = this.byId("dpIndivDob");
      var oTitleCtrl = this.byId(sEntityType === "Company" ? "selectCompanyTitle" : "selectIndivTitle");
      var oGenderCtrl = this.byId(sEntityType === "Company" ? "selectCompanyGender" : "selectIndivGender");
      var oTitleItem = oTitleCtrl && oTitleCtrl.getSelectedItem ? oTitleCtrl.getSelectedItem() : null;
      var oGenderItem = oGenderCtrl && oGenderCtrl.getSelectedItem ? oGenderCtrl.getSelectedItem() : null;

      var oValidationData = {
        entityType: sEntityType,
        customerName: (sEntityType === "Company" ? oCustomer.companyName : ((oCustomer.firstName || "") + " " + (oCustomer.lastName || ""))) || "",
        companyRegNo: oCustomer.regNo || "",
        vatNumber: oCustomer.vatNo || "",
        dateOfBirth: oCustomer.dateOfBirth || "",
        gender: oCustomer.gender || "",
        genderText: oGenderItem ? oGenderItem.getText() : "",
        mobileNumber: oCustomer.telephone || "",
        emailAddress: oCustomer.email || "",
        title: sEntityType === "Company" ? (oCustomer.authRepTitle || "") : (oCustomer.title || ""),
        titleText: oTitleItem ? oTitleItem.getText() : "",
        firstName: sEntityType === "Company" ? (oCustomer.authRepFirstName || "") : (oCustomer.firstName || ""),
        surname: sEntityType === "Company" ? (oCustomer.authRepSurname || "") : (oCustomer.lastName || ""),
        idType: oCustomer.idType || "SA ID Number",
        idNumber: oCustomer.idPassport || ""
      };

      var aValidationErrors = BasicDetailsValidation.validateBasicDetails(
        oValidationData,
        this.getResourceBundle(),
        {
          bDpCompValid: (oDpComp && oDpComp.isValidValue) ? oDpComp.isValidValue() : true,
          bDpIndValid: (oDpInd && oDpInd.isValidValue) ? oDpInd.isValidValue() : true
        }
      );

      if (aValidationErrors && aValidationErrors.length > 0) {
        var that = this;
        var oFirstCtrlToFocus = null;

        aValidationErrors.forEach(function (oErr) {
          var sMsg = oErr.subtitle || oErr.description;
          [oErr.controlId, oErr.secondaryControlId].forEach(function (sCtrlId) {
            if (!sCtrlId) {
              return;
            }
            var oCtrl = that.byId(sCtrlId);
            if (oCtrl && oCtrl.setValueState) {
              oCtrl.setValueState("Error");
              oCtrl.setValueStateText(sMsg);
              if (!oFirstCtrlToFocus && oCtrl.focus) {
                oFirstCtrlToFocus = oCtrl;
              }
            }
          });
        });

        if (!bSilent) {
          var sFirstErrorMsg = aValidationErrors[0].subtitle || aValidationErrors[0].description;
          MessageBox.error(sFirstErrorMsg, {
            title: this.getText("validationErrorTitle"),
            onClose: function () {
              if (oFirstCtrlToFocus && oFirstCtrlToFocus.focus) {
                oFirstCtrlToFocus.focus();
              }
            }
          });
        }
        return false;
      }

      return true;
    },

    onUpdateCustomerName: function () {
      var oAppState = this.getModel("appState");
      var sType = oAppState.getProperty("/customer/type") || "";
      var sBp = oAppState.getProperty("/customer/bpNumber") || ("10002" + Math.floor(10000 + Math.random() * 90000));
      if (!oAppState.getProperty("/customer/bpNumber")) {
        oAppState.setProperty("/customer/bpNumber", sBp);
      }

      var sName = "";
      if (sType === "Company") {
        sName = oAppState.getProperty("/customer/companyName") || this.getText("defaultCompanyName");
      } else {
        var sFirst = oAppState.getProperty("/customer/firstName") || "";
        var sLast = oAppState.getProperty("/customer/lastName") || "";
        sName = (sFirst + " " + sLast).trim() || this.getText("defaultNewCustomerName");
      }

      oAppState.setProperty("/customer/name", sName);
      oAppState.setProperty("/orderHeader/soldToParty", sBp + " - " + sName);
      oAppState.setProperty("/orderHeader/shipToParty", sBp + " - " + sName);
      if (oAppState.getProperty("/orderHeader/orderType")) {
        this._loadPayeeSetByDocType();
      } else {
        this._applyDefaultCustomerPayee();
      }
    },

    onNewCustomerTypeChange: function (oEvent) {
      var nIndex = oEvent.getParameter("selectedIndex");
      this.getView().getModel("wizardModel").setProperty("/newCustomerTypeIndex", nIndex);
      if (nIndex === 1) {
        this.onSelectEntityTypeCompany();
      } else {
        this.onSelectEntityTypeIndividual();
      }
    },

    onCreateShellBpConfirm: function () {
      this.onUpdateCustomerName();
      var oWizardModel = this.getView().getModel("wizardModel");
      oWizardModel.setProperty("/showNewCustomerCapture", false);
      oWizardModel.setProperty("/isCreatingNewCustomer", true);
      this._setupDatePickerLimits();
      this._clearAllBasicDetailsControlStates();
      MessageToast.show(this.getText("basicDetailsReadyToast"));
    },

    onUpdateFullName: function () {
      this.onUpdateCustomerName();
    },

    onUpdateCompanyName: function () {
      this.onUpdateCustomerName();
    },

    // ========================================================
    // STEP 2: ADDRESS VALIDATION
    // ========================================================
    onOpenAddressPluginModal: function () {
      var oWizardModel = this.getView().getModel("wizardModel");
      var bIsNewCustomer = oWizardModel && oWizardModel.getProperty("/isCreatingNewCustomer");

      // 1. Validate basic details of individual or company first ONLY when creating new customer
      if (bIsNewCustomer) {
        var bValid = this._validateBasicDetailsForm(false);
        if (!bValid) {
          return; // Validation failed: errors highlighted, popup NOT opened
        }
      }

      // 2. Open the address plugin popup!
      var that = this;
      var oAppState = this.getModel("appState");

      // Per Fiori Integration Guide:
      // Scenario 1a (New Customer): partner: null, deliveryPartner: null, addressType: "DEFAULT", address: null
      // Scenario 1b (Existing Customer): partner: bpNumber, deliveryPartner: null, addressType: "DEFAULT", address: customerAddress
      var oParams = null;
      if (bIsNewCustomer) {
        oParams = {
          isNewCustomer: true,
          partner: null,
          deliveryPartner: null,
          address: null
        };
      } else {
        var oCust = (oAppState && oAppState.getProperty("/customer")) || {};
        oParams = {
          isNewCustomer: false,
          partner: oCust.bpNumber || null,
          deliveryPartner: null,
          address: (oCust.address && (oCust.address.street || oCust.address.streetName || oCust.address.city)) ? oCust.address : null
        };
      }

      this.openAddressValidationDialog("Default (Billing)", function (oSelectedAddress, response) {
        if (oSelectedAddress) {
          var oAddrObj = {
            street: oSelectedAddress.street || "",
            streetNumber: oSelectedAddress.streetNumber || "",
            streetName: oSelectedAddress.streetName || "",
            suburb: oSelectedAddress.suburb || "",
            city: oSelectedAddress.city || "",
            postalCode: oSelectedAddress.postalCode || "",
            region: oSelectedAddress.region || oSelectedAddress.province || "",
            province: oSelectedAddress.province || oSelectedAddress.region || "",
            country: oSelectedAddress.country || "ZA",
            formatted: oSelectedAddress.formatted || "",
            type: that.getText("defaultBillingAddrType"),
            status: oSelectedAddress.status || "EXISTING",
            statusState: that.formatter.addressStatusState(oSelectedAddress.status),
            dwellingType: oSelectedAddress.dwellingType || "HOUSE",
            latitude: oSelectedAddress.latitude || "",
            longitude: oSelectedAddress.longitude || "",
            deliveryPartner: oSelectedAddress.deliveryPartner || null,
            score: oSelectedAddress.score || null,
            scoreString: oSelectedAddress.scoreString || ""
          };
          oAppState.setProperty("/customer/address", oAddrObj);
          oAppState.setProperty("/delivery/address", oAddrObj);
          oAppState.setProperty("/delivery/billToAddress", {
            street: oSelectedAddress.street || "",
            city: oSelectedAddress.city || "",
            state: oSelectedAddress.region || oSelectedAddress.province || "",
            postalCode: oSelectedAddress.postalCode || "",
            country: oSelectedAddress.country || that.getText("defaultCountrySouthAfrica"),
            phone: oAppState.getProperty("/customer/telephone") || ""
          });
          oAppState.setProperty("/addressCaptureResponse", response);

          if (!oAddrObj.latitude || !oAddrObj.longitude) {
            that._geocodeAddressCoordinates(oAddrObj).then(function (oCoords) {
              var sLat = String((oCoords && oCoords.latitude) || "").trim();
              var sLng = String((oCoords && oCoords.longitude) || "").trim();
              if (sLat && sLng) {
                oAppState.setProperty("/customer/address/latitude", sLat);
                oAppState.setProperty("/customer/address/longitude", sLng);
                oAppState.setProperty("/delivery/address/latitude", sLat);
                oAppState.setProperty("/delivery/address/longitude", sLng);
                oAppState.setProperty("/delivery/billToAddress/latitude", sLat);
                oAppState.setProperty("/delivery/billToAddress/longitude", sLng);
              }
            });
          }

          // Mark address validated in wizard model
          that.getView().getModel("wizardModel").setProperty("/addressValidated", true);
          that._updatePendingActionText();

          // Check if existing customer and address was modified/captured in plugin
          var sStatus = (oAddrObj.status || "").toUpperCase();
          var bIsModified = sStatus === "MODIFIED" || sStatus === "NEW";
          var bIsExistingCustomer = !that.getView().getModel("wizardModel").getProperty("/isCreatingNewCustomer") &&
                                    that.getView().getModel("wizardModel").getProperty("/customerSelected");

          var oStepCustomer = that.byId("stepCustomer");
          var oWizard = that.byId("salesOrderWizard");

          if (bIsExistingCustomer && bIsModified) {
            that.getView().getModel("wizardModel").setProperty("/showUpdateCustomerAddress", true);
            that.getView().getModel("wizardModel").setProperty("/customerAddressUpdateError", "");
            if (oStepCustomer) {
              oStepCustomer.setValidated(false);
            }
            if (oWizard && oStepCustomer) {
              oWizard.discardProgress(oStepCustomer);
              oWizard.invalidateStep(oStepCustomer);
            }
          } else {
            that.getView().getModel("wizardModel").setProperty("/showUpdateCustomerAddress", false);
            that.getView().getModel("wizardModel").setProperty("/customerAddressUpdateError", "");
            if (oStepCustomer) {
              oStepCustomer.setValidated(true);
            }
            if (oWizard && oStepCustomer) {
              oWizard.validateStep(oStepCustomer);
            }
          }

          MessageToast.show(that.getText("addressCapturedToast", [oAddrObj.status, oAddrObj.formatted || oAddrObj.status]));
        }
      }, oParams);
    },

    onProceedToStep2: function () {
      var oWizardModel = this.getView().getModel("wizardModel");
      if (oWizardModel && oWizardModel.getProperty("/showUpdateCustomerAddress")) {
        MessageBox.warning(this.getText("saveUpdatedAddressBeforeProceedWarning"));
        return;
      }
      var bIsNew = oWizardModel && oWizardModel.getProperty("/isCreatingNewCustomer");
      if (bIsNew) {
        if (!this._validateBasicDetailsForm(false)) {
          return;
        }
        var oAppState = this.getModel("appState");
        var oCustAddr = oAppState && oAppState.getProperty("/customer/address");
        if (!oCustAddr || !oCustAddr.formatted) {
          MessageBox.warning(this.getText("validateAddressBeforeMarketingWarning"));
          return;
        }
      }

      var oWizard = this.byId("salesOrderWizard");
      var oStepConsent = this.byId("stepConsent");
      var oStepCustomer = this.byId("stepCustomer");
      if (oStepCustomer) {
        oStepCustomer.setValidated(true);
      }
      if (oWizard && oStepConsent) {
        oWizard.validateStep(oStepCustomer);
        oWizard.goToStep(oStepConsent);
      }
    },

    onProceedToStep3: function () {
      var oWizard = this.byId("salesOrderWizard");
      var oStepConsent = this.byId("stepConsent");
      var oStepOrderType = this.byId("stepOrderType");
      if (oStepConsent) {
        oStepConsent.setValidated(true);
      }
      if (oWizard && oStepOrderType) {
        if (oStepConsent) {
          oWizard.validateStep(oStepConsent);
        }
        var oAppState = this.getModel("appState");
        var bHasOrderType = !!(oAppState && oAppState.getProperty("/orderHeader/orderType"));
        oStepOrderType.setValidated(bHasOrderType);
        if (bHasOrderType) {
          oWizard.validateStep(oStepOrderType);
        } else {
          oWizard.invalidateStep(oStepOrderType);
        }
        oWizard.goToStep(oStepOrderType);
      }
    },

    onSelectSuggestedAddress: function (oEvent) {
      var oItem = oEvent.getParameter("listItem");
      var oSelectedAddress = oItem.getBindingContext("addresses").getObject();
      var oAppState = this.getModel("appState");
      var that = this;

      var oAddrObj = {
        street: oSelectedAddress.street || "",
        city: oSelectedAddress.city || "",
        postalCode: oSelectedAddress.postalCode || "",
        region: oSelectedAddress.region || "",
        formatted: oSelectedAddress.formatted || "",
        type: this.getText("defaultBillingAddrType"),
        status: oSelectedAddress.status || "EXISTING",
        statusState: that.formatter.addressStatusState(oSelectedAddress.status)
      };
      oAppState.setProperty("/customer/address", oAddrObj);
      oAppState.setProperty("/delivery/address", oAddrObj);
      this.getView().getModel("wizardModel").setProperty("/addressValidated", true);
      this._updatePendingActionText();
      MessageToast.show(this.getText("selectedAddressToast", [oAddrObj.formatted]));
    },

    onEnterNewAddressInWizard: function () {
      var oAddressesModel = this.getModel("addresses");
      var aAddresses = oAddressesModel.getData() || [];
      var oNewAddr = {
        id: "addr-" + (aAddresses.length + 1),
        street: "88 Grayston Drive",
        city: "Sandton",
        postalCode: "2196",
        region: "Gauteng",
        country: "South Africa",
        formatted: "88 Grayston Drive, Sandton, 2196, Gauteng",
        status: "NEW",
        statusState: "Information",
        note: "Newly entered customer address",
        isDefault: true
      };
      aAddresses.unshift(oNewAddr);
      oAddressesModel.setData(aAddresses);
      this.getModel("appState").setProperty("/customer/address", oNewAddr);
      this.getView().getModel("wizardModel").setProperty("/addressValidated", true);
      this._updatePendingActionText();
      MessageToast.show(this.getText("newAddressEnteredToast"));
    },

    onEditAddressInWizard: function () {
      var oAddressesModel = this.getModel("addresses");
      var aAddresses = oAddressesModel.getData() || [];
      if (aAddresses.length > 0) {
        aAddresses[0].street = "12 Rivonia Road, Suite 402";
        aAddresses[0].formatted = "12 Rivonia Road, Suite 402, Sandton, 2196, Gauteng";
        aAddresses[0].status = "MODIFIED";
        aAddresses[0].statusState = "Warning";
        aAddresses[0].note = "Modified by agent: Suite number added";
        oAddressesModel.setData(aAddresses);
        this.getModel("appState").setProperty("/customer/address", aAddresses[0]);
        this.getView().getModel("wizardModel").setProperty("/addressValidated", true);
        if (!this.getView().getModel("wizardModel").getProperty("/isCreatingNewCustomer") &&
            this.getView().getModel("wizardModel").getProperty("/customerSelected")) {
          this.getView().getModel("wizardModel").setProperty("/showUpdateCustomerAddress", true);
          this.getView().getModel("wizardModel").setProperty("/customerAddressUpdateError", "");
          var oStepCustomerEdit = this.byId("stepCustomer");
          var oWizardEdit = this.byId("salesOrderWizard");
          if (oStepCustomerEdit) {
            oStepCustomerEdit.setValidated(false);
          }
          if (oWizardEdit && oStepCustomerEdit) {
            oWizardEdit.discardProgress(oStepCustomerEdit);
            oWizardEdit.invalidateStep(oStepCustomerEdit);
          }
        }
        this._updatePendingActionText();
        MessageToast.show(this.getText("addressModifiedToast"));
      }
    },

    _clearAddressNameTitleValueStates: function (sTitleCtrlId, sNameCtrlId) {
      [sTitleCtrlId, sNameCtrlId].forEach(function (sCtrlId) {
        var oCtrl = sCtrlId && this.byId(sCtrlId);
        if (oCtrl && oCtrl.setValueState) {
          oCtrl.setValueState("None");
          if (oCtrl.setValueStateText) {
            oCtrl.setValueStateText("");
          }
        }
      }, this);
    },

    _validateAddressNameTitleFields: function (sTitleCtrlId, sNameCtrlId, sTitleVal, sNameVal, bSilent) {
      var oTitleCtrl = this.byId(sTitleCtrlId);
      var oNameCtrl = this.byId(sNameCtrlId);
      var sTrimmedTitle = String(sTitleVal || "").trim();
      var sTrimmedName = String(sNameVal || "").trim();
      var oFirstInvalidCtrl = null;
      var sFirstErrMsg = "";

      if (oTitleCtrl && oTitleCtrl.setValueState) {
        if (!sTrimmedTitle) {
          var sTitleErr = this.getText("valTitleMandatory");
          oTitleCtrl.setValueState("Error");
          if (oTitleCtrl.setValueStateText) {
            oTitleCtrl.setValueStateText(sTitleErr);
          }
          oFirstInvalidCtrl = oTitleCtrl;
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
          if (!oFirstInvalidCtrl) {
            oFirstInvalidCtrl = oNameCtrl;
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
      } else if (!sFirstErrMsg) {
        if (!sTrimmedName) {
          sFirstErrMsg = this.getText("valCustomerNameMandatory");
        } else if (!/^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/.test(sTrimmedName)) {
          sFirstErrMsg = this.getText("valCustomerNameAlphaOnly");
        }
      }

      if (sFirstErrMsg) {
        if (!bSilent) {
          MessageBox.error(sFirstErrMsg, {
            title: this.getText("validationErrorTitle"),
            onClose: function () {
              if (oFirstInvalidCtrl && oFirstInvalidCtrl.focus) {
                oFirstInvalidCtrl.focus();
              }
            }
          });
        }
        return false;
      }
      return true;
    },

    _resolveEntityPropertyByName: function (oODataModel, sEntityName, aPreferredNames, rFallbackPattern) {
      var oServiceMetadata = oODataModel && oODataModel.getServiceMetadata && oODataModel.getServiceMetadata();
      var aEntityProps = [];
      if (oServiceMetadata && oServiceMetadata.dataServices && Array.isArray(oServiceMetadata.dataServices.schema)) {
        oServiceMetadata.dataServices.schema.forEach(function (oSchema) {
          if (Array.isArray(oSchema.entityType)) {
            oSchema.entityType.forEach(function (oEnt) {
              if (oEnt && oEnt.name === sEntityName && Array.isArray(oEnt.property)) {
                oEnt.property.forEach(function (oProp) {
                  if (oProp && oProp.name) {
                    aEntityProps.push(oProp.name);
                  }
                });
              }
            });
          }
        });
      }
      if (aEntityProps.length === 0) {
        return { metadataLoaded: false, propertyName: "" };
      }
      var i, j, sCandidateLower;
      for (i = 0; i < aPreferredNames.length; i++) {
        sCandidateLower = String(aPreferredNames[i] || "").toLowerCase();
        for (j = 0; j < aEntityProps.length; j++) {
          if (String(aEntityProps[j]).toLowerCase() === sCandidateLower) {
            return { metadataLoaded: true, propertyName: aEntityProps[j] };
          }
        }
      }
      if (rFallbackPattern) {
        for (j = 0; j < aEntityProps.length; j++) {
          if (rFallbackPattern.test(aEntityProps[j])) {
            return { metadataLoaded: true, propertyName: aEntityProps[j] };
          }
        }
      }
      return { metadataLoaded: true, propertyName: "" };
    },

    onUpdateDelAddrFieldChange: function (oEvent) {
      var oSource = oEvent && oEvent.getSource && oEvent.getSource();
      var oAppState = this.getModel("appState");
      var bIsSelect = oSource === this.byId("selectUpdateDelAddrTitle");
      if (oSource && oSource.getValue) {
        var sRaw = (oEvent.getParameter && oEvent.getParameter("value") !== undefined)
          ? oEvent.getParameter("value")
          : oSource.getValue();
        var sValToSet = bIsSelect ? sRaw : String(sRaw || "").replace(/[^a-zA-Z ]/g, "");
        if (!bIsSelect && sValToSet !== String(sRaw || "")) {
          oSource.setValue(sValToSet);
        }
        var oBinding = oSource.getBinding("value");
        if (oBinding) {
          oBinding.setValue(sValToSet);
        } else if (oAppState && !bIsSelect) {
          oAppState.setProperty("/delivery/deliveryAddressCustomerName", sValToSet);
        }
      }
      if (oAppState) {
        var sTitleVal = String(oAppState.getProperty("/delivery/deliveryAddressCustomerTitle") || "").trim();
        var sNameVal = String(oAppState.getProperty("/delivery/deliveryAddressCustomerName") || "").trim();
        var bNameValid = !!sNameVal && /^[a-zA-Z]+(?:\s+[a-zA-Z]+)*$/.test(sNameVal);
        if (oSource && oSource.getValueState && oSource.getValueState() === "Error") {
          var bCtrlValid = bIsSelect ? !!sTitleVal : bNameValid;
          if (bCtrlValid) {
            oSource.setValueState("None");
            if (oSource.setValueStateText) {
              oSource.setValueStateText("");
            }
          }
        }
        if (sTitleVal && bNameValid &&
            (oAppState.getProperty("/delivery/deliveryAddressUpdateError") === this.getText("valTitleMandatory") ||
             oAppState.getProperty("/delivery/deliveryAddressUpdateError") === this.getText("valCustomerNameMandatory") ||
             oAppState.getProperty("/delivery/deliveryAddressUpdateError") === this.getText("valCustomerNameAlphaOnly"))) {
          oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
        }
      }
    },

    onUpdateCustomerAddress: function () {
      var oAppState = this.getModel("appState");
      var oCustomer = oAppState.getProperty("/customer") || {};
      var sType = oCustomer.type || "";
      var sBp = oCustomer.bpNumber || oCustomer.BpId || "";

      if (!sBp) {
        MessageBox.error(this.getText("noBpNumberError"));
        return;
      }

      var oAddr = oCustomer.address || {};
      if (!oAddr || !oAddr.formatted) {
        MessageBox.warning(this.getText("modifyOrValidateAddressWarning"));
        return;
      }

      var sName = String(oCustomer.name || (oCustomer.firstName ? (oCustomer.firstName + " " + (oCustomer.lastName || "")).trim() : "") || oCustomer.CustomerName || oCustomer.companyName || "").trim();
      var aNameParts = sName ? sName.split(/\s+/).filter(Boolean) : [];
      var sFirstNamePart = String(oCustomer.firstName || oCustomer.fname || aNameParts[0] || sName || "").trim();
      var sLastNamePart = String(oCustomer.lastName || oCustomer.sname || (aNameParts.length > 1 ? aNameParts.slice(1).join(" ") : sName) || "").trim();
      var sCustomerTitle = String(oCustomer.title || "Mr").trim();

      var sUserId = "259703";
      var oFilterModel = this.getView().getModel("filterModel");
      if (oFilterModel && oFilterModel.getProperty("/userId")) {
        sUserId = oFilterModel.getProperty("/userId");
      }

      var oQuickAppPayload = {
        userId: sUserId,
        bpId: sBp,
        coBpId: sType === "Company" ? sBp : "",
        entityType: sType,
        customerName: sName,
        title: sCustomerTitle,
        fName: sFirstNamePart,
        sName: sLastNamePart,
        inits: sFirstNamePart ? sFirstNamePart.charAt(0).toUpperCase() : "",
        idType: oCustomer.idType || "ZPASS",
        idNo: oCustomer.idPassport || oCustomer.IdNo || "",
        dob: oCustomer.dateOfBirth || oCustomer.dob || "1990-01-01",
        gender: oCustomer.gender || "Male",
        cellPhone: oCustomer.telephone || oCustomer.cellno || "",
        homePhone: oCustomer.telephone || oCustomer.cellno || "",
        eMail: oCustomer.email || oCustomer.Email || "",
        coName: sType === "Company" ? sName : (oCustomer.companyName || ""),
        coRegNumber: oCustomer.regNo || oCustomer.coRegNumber || "",
        vatNumber: oCustomer.vatNo || oCustomer.vatNumber || "",
        dwellingType: oAddr.dwellingType || "HOUSE",
        homeStreeName: oAddr.streetName || oAddr.street || "",
        homeSuburb: oAddr.suburb || "",
        homeCity: oAddr.city || "",
        homePostalCode: oAddr.postalCode || "",
        homeProvince: oAddr.province || oAddr.region || "",
        homeCountry: oAddr.country || "ZA",
        homeLatitude: oAddr.latitude || "-26.1076",
        homeLongitude: oAddr.longitude || "28.0567",
        delStreeName: oAddr.streetName || oAddr.street || "",
        delSuburb: oAddr.suburb || "",
        delCity: oAddr.city || "",
        delPostalCode: oAddr.postalCode || "",
        delProvince: oAddr.province || oAddr.region || "",
        delCountry: oAddr.country || "ZA",
        delLatitude: oAddr.latitude || "-26.1076",
        delLongitude: oAddr.longitude || "28.0567",
        delSameAsRes: "Y",
        postSameAsRes: "Y",
        marketingOption: "Y",
        prefCorrLang: "EN",
        prefCorrMethod: "EMAIL",
        stmtCorrMethod: "EMAIL",
        ctzship: oCustomer.citizenship || "ZA"
      };

      var that = this;
      var CustManageModel = (this.getOwnerComponent() && this.getOwnerComponent().getModel('ZCRM_CUSTOMER_MANAGE_SRV')) ||
                            this.getView().getModel('ZCRM_CUSTOMER_MANAGE_SRV') ||
                            this._getOriginationsODataModel();

      that.getView().getModel("wizardModel").setProperty("/customerAddressUpdateError", "");
      sap.ui.core.BusyIndicator.show(0);

      function finalizeAddressUpdate(sReturnedBp) {
        sap.ui.core.BusyIndicator.hide();
        var sFinalBp = String(sReturnedBp || sBp || "").trim();
        if (!oCustomer.selectedBpNumber) {
          oCustomer.selectedBpNumber = sBp;
        }
        oCustomer.bpNumber = sFinalBp;
        oCustomer.BpId = sFinalBp;
        oCustomer.address = oAddr;
        oCustomer.addressUpdated = true;

        oAppState.setProperty("/customer", oCustomer);
        oAppState.setProperty("/delivery/address", oAddr);
        oAppState.setProperty("/delivery/addressCreatedCustomerNo", sFinalBp);
        oAppState.setProperty("/delivery/shipTo", sFinalBp);
        oAppState.setProperty("/delivery/shipToName", sFinalBp + " - " + sName);
        oAppState.setProperty("/delivery/userSelectedShipTo", false);
        oAppState.setProperty("/orderHeader/soldToParty", sFinalBp + " - " + sName);
        oAppState.setProperty("/orderHeader/shipToParty", sFinalBp + " - " + sName);
        if (!oAppState.getProperty("/orderHeader/orderType")) {
          that._applyDefaultCustomerPayee();
        }
        that._loadPartnerDropdowns();

        var oCustomersModel = that.getModel("customers") ||
                              (that.getOwnerComponent() && that.getOwnerComponent().getModel("customers")) ||
                              that.getView().getModel("customers");
        if (oCustomersModel) {
          var aCustomers = oCustomersModel.getData() || [];
          if (Array.isArray(aCustomers)) {
            var oExisting = aCustomers.find(function (c) {
              return (c.bpNumber === sFinalBp || c.BpId === sFinalBp);
            });
            if (oExisting) {
              oExisting.address = JSON.parse(JSON.stringify(oAddr));
              oCustomersModel.setData(aCustomers);
              oCustomersModel.setProperty("/results", aCustomers);
              oCustomersModel.refresh(true);
            }
          }
        }

        var oWizardModel = that.getView().getModel("wizardModel");
        oWizardModel.setProperty("/showUpdateCustomerAddress", false);
        oWizardModel.setProperty("/customerAddressUpdateError", "");
        oWizardModel.setProperty("/addressValidated", true);

        var oStepCustomer = that.byId("stepCustomer");
        if (oStepCustomer) {
          oStepCustomer.setValidated(true);
        }
        var oWizard = that.byId("salesOrderWizard");
        if (oWizard && oStepCustomer) {
          oWizard.validateStep(oStepCustomer);
        }

        MessageToast.show(that.getText("customerAddressUpdatedToast", [sFinalBp]));
      }

      CustManageModel.create("/QuickAppSet", oQuickAppPayload, {
        success: function (oData) {
          var sBackendErr = that._extractBackendEntityError(oData, that.getText("updateCustomerAddressFailed"));
          if (sBackendErr) {
            sap.ui.core.BusyIndicator.hide();
            var oWizardModelErr = that.getView().getModel("wizardModel");
            if (oWizardModelErr) {
              oWizardModelErr.setProperty("/showUpdateCustomerAddress", true);
              oWizardModelErr.setProperty("/customerAddressUpdateError", sBackendErr);
            }
            var oStepCustomerErr = that.byId("stepCustomer");
            if (oStepCustomerErr) {
              oStepCustomerErr.setValidated(false);
            }
            MessageBox.error(sBackendErr, {
              title: that.getText("updateCustomerAddressErrorTitle")
            });
            return;
          }
          var sReturnedBp = String(
            (oData && (
              oData.bpId || oData.bpNumber || oData.coBpId || oData.BpId ||
              oData.kunnr || oData.Kunnr || oData.KUNNR ||
              oData.CustomerID || oData.CustomerId || oData.customerId || oData.Customer
            )) || ""
          ).trim() || sBp;
          finalizeAddressUpdate(sReturnedBp);
        },
        error: function (oError) {
          sap.ui.core.BusyIndicator.hide();
          var sErrMsg = that._extractODataErrorMessage(oError, that.getText("updateCustomerAddressFailed"));
          var oWizardModelErr = that.getView().getModel("wizardModel");
          if (oWizardModelErr) {
            oWizardModelErr.setProperty("/showUpdateCustomerAddress", true);
            oWizardModelErr.setProperty("/customerAddressUpdateError", sErrMsg);
          }
          var oStepCustomerErr = that.byId("stepCustomer");
          if (oStepCustomerErr) {
            oStepCustomerErr.setValidated(false);
          }
          MessageBox.error(sErrMsg, {
            title: that.getText("updateCustomerAddressErrorTitle")
          });
        }
      });
    },

    onExecuteCreateCustomer: function () {
      var oAppState = this.getModel("appState");
      var oCustomer = oAppState.getProperty("/customer") || {};
      var sType = oCustomer.type || "";
          //oCustomer.bpNumber="";
          oAppState.setProperty("/customer/bpNumber",'');
      // Form validation
      if (!this._validateBasicDetailsForm(false)) {
        return;
      }

      // Check address
      if (!oCustomer.address || !oCustomer.address.formatted) {
        MessageBox.warning(this.getText("validateOrSelectAddressBeforeCreateWarning"));
        return;
      }

      // Check marketing info (since creation is now performed in Marketing Information wizard)
      var sMarketToYou = oAppState.getProperty("/marketing/marketToYou");
      if (!sMarketToYou) {
        MessageBox.warning(this.getText("fillMarketingBeforeCreateWarning"));
        return;
      }

      // Customer name computation
      var sName = "";
      if (sType === "Company") {
        sName = (oCustomer.companyName || this.getText("defaultNewCompanyName")).trim();
      } else {
        sName = ((oCustomer.firstName || "") + " " + (oCustomer.lastName || "")).trim() || this.getText("defaultNewCustomerName");
      }

      var oAddr = oCustomer.address || {};
      var sUserId = "259703";
      var oFilterModel = this.getView().getModel("filterModel");
      if (oFilterModel && oFilterModel.getProperty("/userId")) {
        sUserId = oFilterModel.getProperty("/userId");
      }

      // Construct QuickApp entity payload for ZCRM_ORIGINATIONS_SRV QuickAppSet
      //var sBp = oCustomer.bpNumber || oCustomer.BpId || "";
      var sBp = "";
      var oQuickAppPayload = {
        userId: sUserId,
        bpId: sBp,
        coBpId: sType === "Company" ? sBp : "",
        entityType: sType,
        customerName: sName,
        title: sType === "Company" ? (oCustomer.authRepTitle || "0001") : (oCustomer.title || "0001"),
        //title: "0001",
        fName: sType === "Company" ? (oCustomer.authRepFirstName || "") : (oCustomer.firstName || ""),
        sName: sType === "Company" ? (oCustomer.authRepSurname || "") : (oCustomer.lastName || ""),
        inits: sType === "Company" ? ((oCustomer.authRepFirstName || "C").charAt(0)) : ((oCustomer.firstName || "T").charAt(0)),
        idType: oCustomer.idType || "ZPASS",
        //idType: "ZPASS",
        idNo: oCustomer.idPassport || "",
        dob: oCustomer.dateOfBirth || "",
        //dob: "2005-03-11",
        gender: oCustomer.gender,
        cellPhone: oCustomer.telephone || "",
        homePhone: oCustomer.telephone || "",
        eMail: oCustomer.email || "",
        coName: oCustomer.companyName || (sType === "Company" ? sName : ""),
        coRegNumber: oCustomer.regNo || "",
        vatNumber: oCustomer.vatNo || "",
        dwellingType: oAddr.dwellingType || "HOUSE",
        homeStreeName: oAddr.streetName || oAddr.street || "",
        homeSuburb: oAddr.suburb || "",
        homeCity: oAddr.city || "",
        homePostalCode: oAddr.postalCode || "",
        homeProvince: oAddr.province || oAddr.region || "",
        homeCountry: oAddr.country || "ZA",
        homeLatitude: oAddr.latitude || "-26.1076",
        homeLongitude: oAddr.longitude || "28.0567",
        delStreeName: oAddr.streetName || oAddr.street || "",
        delSuburb: oAddr.suburb || "",
        delCity: oAddr.city || "",
        delPostalCode: oAddr.postalCode || "",
        delProvince: oAddr.province || oAddr.region || "",
        delCountry: oAddr.country || "ZA",
        delLatitude: oAddr.latitude || "-26.1076",
        delLongitude: oAddr.longitude || "28.0567",
        delSameAsRes: "Y",
        postSameAsRes: "Y",
        marketingOption: sMarketToYou === "Yes" ? "Y" : "N",
        prefCorrLang: oAppState.getProperty("/marketing/marketingLanguage") || "EN",
        prefCorrMethod: oAppState.getProperty("/marketing/marketingCorrespondenceMethod") || "EMAIL",
        stmtCorrMethod: oAppState.getProperty("/marketing/statementCorrespondenceMethod") || "EMAIL",
       // ctzship:oCustomer.citizenship
        ctzship:"ZA"
        //"vatNumber": "12345",
      };

      var that = this;
      var oOrigModel = this._getOriginationsODataModel();
      sap.ui.core.BusyIndicator.show(0);

      function finalizeCustomerCreation(sCreatedBp) {
        sap.ui.core.BusyIndicator.hide();
        var sFinalBp = sCreatedBp || "";
        oCustomer.bpNumber = sFinalBp;
        oCustomer.BpId = sFinalBp;
        oCustomer.selectedBpNumber = sFinalBp;
        oCustomer.addressUpdated = false;
        oCustomer.name = sName;
        oCustomer.CustomerName = sName;

        oAppState.setProperty("/customer", oCustomer);
        oAppState.setProperty("/orderHeader/soldToParty", sFinalBp + " - " + sName);
        oAppState.setProperty("/orderHeader/shipToParty", sFinalBp + " - " + sName);
        oAppState.setProperty("/delivery/address", oCustomer.address);
        oAppState.setProperty("/delivery/addressCreatedCustomerNo", "");
        oAppState.setProperty("/delivery/deliveryAddressUpdated", false);
        oAppState.setProperty("/delivery/deliveryAddressUpdatePending", false);
        oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
        oAppState.setProperty("/delivery/shipTo", sFinalBp);
        oAppState.setProperty("/delivery/shipToOptions", []);
        oAppState.setProperty("/delivery/userSelectedShipTo", false);
        oAppState.setProperty("/delivery/shipToLocked", false);
        oAppState.setProperty("/delivery/deliveryAddressCapturedViaDialog", false);
        that._loadPartnerDropdowns();

        // Save customer to the customers model list
        var oCustomersModel = that.getModel("customers") ||
                              (that.getOwnerComponent() && that.getOwnerComponent().getModel("customers")) ||
                              that.getView().getModel("customers");
        if (oCustomersModel) {
          var aCustomers = oCustomersModel.getData() || [];
          if (!Array.isArray(aCustomers)) {
            aCustomers = [];
          }
          aCustomers.unshift(JSON.parse(JSON.stringify(oCustomer)));
          oCustomersModel.setData(aCustomers);
          oCustomersModel.setProperty("/results", aCustomers);
          oCustomersModel.refresh(true);
        }

        // Update wizard model state
        var oWizardModel = that.getView().getModel("wizardModel");
        oWizardModel.setProperty("/customerSelected", true);
        oWizardModel.setProperty("/isCreatingNewCustomer", false);
        oWizardModel.setProperty("/isNewlyCreatedCustomer", true);
        oWizardModel.setProperty("/searchPanelExpanded", false);

        // Validate Step 1 and Step 2 only. Do NOT auto-navigate to Step 3 -
        // the "Proceed to Step 3: Order Type" button is displayed in Step 2
        // (see view) and the user moves forward by clicking it (onProceedToStep3).
        var oStepCustomer = that.byId("stepCustomer");
        if (oStepCustomer) {
          oStepCustomer.setValidated(true);
        }
        var oStepConsent = that.byId("stepConsent");
        if (oStepConsent) {
          oStepConsent.setValidated(true);
        }
        var oWizard = that.byId("salesOrderWizard");
        if (oWizard) {
          if (oStepCustomer) {
            oWizard.validateStep(oStepCustomer);
          }
          if (oStepConsent) {
            oWizard.validateStep(oStepConsent);
          }
        }
        that._updateConsentStepValidation();

        MessageToast.show(that.getText("newCustomerCreatedToast", [sName, sFinalBp]));
      }

      var CustManageModel= this.getOwnerComponent().getModel('ZCRM_CUSTOMER_MANAGE_SRV'); 
      // Call ZCRM_ORIGINATIONS_SRV QuickAppSet to create new customer
      CustManageModel.create("/QuickAppSet", oQuickAppPayload, {
        success: function (oData) {
          var sBackendErr = that._extractBackendEntityError(oData, that.getText("customerCreationFailed"));
          if (sBackendErr) {
            sap.ui.core.BusyIndicator.hide();
            MessageBox.error(sBackendErr, {
              title: that.getText("customerCreationErrorTitle")
            });
            return;
          }
          var sCreatedBp = (oData && (oData.bpId || oData.bpNumber || oData.coBpId || oData.BpId)) || "";
          finalizeCustomerCreation(sCreatedBp);
        },
        error: function (oError) {
          sap.ui.core.BusyIndicator.hide();
          that._showBackendError(oError, that.getText("customerCreationErrorTitle"));
        }
      });
    },

    onChangeCustomerClick: function () {
      var oWizardModel = this.getView().getModel("wizardModel");
      oWizardModel.setProperty("/searchPanelExpanded", true);
      this.onSearchCustomerClick();
    },

    // ========================================================
    // STEP 2: MARKETING INFORMATION & STEP 3 ACTIVATION
    // ========================================================
    onMarketToYouChange: function (oEvent) {
      var sKey = oEvent.getParameter("selectedItem") ? oEvent.getParameter("selectedItem").getKey() : "";
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/marketing/marketToYou", sKey);
      if (sKey === "No") {
        // Clear dependent marketing options when user selects No
        oAppState.setProperty("/marketing/marketingLanguage", "");
        oAppState.setProperty("/marketing/marketingCorrespondenceMethod", "");
        oAppState.setProperty("/marketing/creditBureauCheck", "");
      }
      this._updateConsentStepValidation();
    },

    onMarketingFieldChange: function () {
      this._updateConsentStepValidation();
    },

    // Step 2 (Marketing Consent) unlocks the "Proceed to step 3" button:
    //  - If marketToYou is "No": valid immediately (for existing customer, or after creation for new customer)
    //  - If marketToYou is "Yes": only valid once Marketing Language, Marketing Correspondence Method,
    //    and Credit Bureau Check are all selected
    //  - For new customer creation: Step 3 button only displays after customer creation
    _updateConsentStepValidation: function () {
      var oStepConsent = this.byId("stepConsent");
      var oWizard = this.byId("salesOrderWizard");
      if (!oStepConsent || !oWizard) {
        return;
      }
      var oAppState = this.getModel("appState");
      var oWizardModel = this.getView().getModel("wizardModel");
      var bNewCustomerPending = !!oWizardModel && !!oWizardModel.getProperty("/isCreatingNewCustomer") &&
                                !oWizardModel.getProperty("/isNewlyCreatedCustomer");
      var sMarketToYou = oAppState ? oAppState.getProperty("/marketing/marketToYou") : "";
      var sLanguage = oAppState ? oAppState.getProperty("/marketing/marketingLanguage") : "";
      var sMethod = oAppState ? oAppState.getProperty("/marketing/marketingCorrespondenceMethod") : "";
      var sCreditCheck = oAppState ? oAppState.getProperty("/marketing/creditBureauCheck") : "";
      var oCustomer = oAppState ? (oAppState.getProperty("/customer") || {}) : {};

      var bMarketingFilled = false;
      if (sMarketToYou === "No") {
        bMarketingFilled = true;
      } else if (sMarketToYou === "Yes") {
        bMarketingFilled = !!sLanguage && !!sMethod && !!sCreditCheck;
      }

      var bValid = bMarketingFilled && !bNewCustomerPending && !!oCustomer.bpNumber;

      oStepConsent.setValidated(bValid);
      if (bValid) {
        oWizard.validateStep(oStepConsent);
      } else {
        oWizard.invalidateStep(oStepConsent);
      }
      this._applyWizardNextButtonText("stepConsent");
    },

    // ========================================================
    // STEP 3: ORDER TYPE
    // ========================================================
    onOrderTypeStepActivate: function (oEvent) {
      this.onWizardStepActivate(oEvent);
      this._updateOrderTypeStepValidation();
    },

    _syncTvLicenseState: function () {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return;
      }
      var aCart = oAppState.getProperty("/cart") || [];
      var bTvLicRequired = aCart.some(function (oCartItem) {
        return String(oCartItem.tvLicReq || "").toUpperCase() === "Y";
      });
      var sTvLicenseType = (oAppState.getProperty("/orderHeader/tvLicenseType") || "").trim();
      var sOrderType = (oAppState.getProperty("/orderHeader/orderType") || "").trim();

      oAppState.setProperty("/orderHeader/tvLicenseRequired", bTvLicRequired);

      var bCartChanged = false;
      aCart.forEach(function (oCartItem) {
        if (String(oCartItem.tvLicReq || "").toUpperCase() === "Y") {
          if (oCartItem.tvLicenseType !== sTvLicenseType) {
            oCartItem.tvLicenseType = sTvLicenseType;
            bCartChanged = true;
          }
        } else if (oCartItem.tvLicenseType) {
          oCartItem.tvLicenseType = "";
          bCartChanged = true;
        }
      });
      if (bCartChanged) {
        oAppState.setProperty("/cart", aCart);
      }

      var oTvSelect = this.byId("selTvLicenseTypeDropdown");
      if (oTvSelect) {
        oTvSelect.setValueState("None");
      }

      var oWizard = this.byId("salesOrderWizard");
      var oStepOrderType = this.byId("stepOrderType");
      var bOrderTypeValid = !!sOrderType;
      if (oStepOrderType) {
        oStepOrderType.setValidated(bOrderTypeValid);
        if (oWizard) {
          if (bOrderTypeValid) {
            oWizard.validateStep(oStepOrderType);
          } else {
            oWizard.invalidateStep(oStepOrderType);
          }
        }
      }

      this._updateProductsStepValidation();
    },

    _updateOrderTypeStepValidation: function () {
      this._syncTvLicenseState();
      var oAppState = this.getModel("appState");
      var sOrderType = (oAppState && oAppState.getProperty("/orderHeader/orderType") || "").trim();
      var bValid = !!sOrderType;
      this._applyWizardNextButtonText("stepOrderType");
      return bValid;
    },

    onOrderTypeChange: function (oEvent) {
      var oItem = oEvent.getParameter("selectedItem");
      var sKey = oItem ? (oItem.getKey() || "").trim() : "";
      var oAppState = this.getModel("appState");
      var oSelect = this.byId("selOrderTypeDropdown");

      if (!sKey) {
        oAppState.setProperty("/orderHeader/orderType", "");
        oAppState.setProperty("/orderHeader/orderTypeName", "");
        oAppState.setProperty("/orderHeader/orderTypeDesc", "");
        oAppState.setProperty("/review/orderDetails/salesOrderType", "");
        if (oSelect) {
          oSelect.setValueState("Error");
          oSelect.setValueStateText(this.getText("selectOrderTypeErrorText"));
        }
        this._loadPayeeSetByDocType("");
        this._updateOrderTypeStepValidation();
        return;
      }

      if (oSelect) {
        oSelect.setValueState("None");
      }

      var sItemText = oItem.getText() || "";
      var sExtractedName = "";
      if (sItemText.indexOf(" - ") !== -1) {
        sExtractedName = sItemText.split(" - ").slice(1).join(" - ").trim();
      } else if (sItemText && sItemText !== sKey) {
        sExtractedName = sItemText;
      }

      var sOrderTypeName = sExtractedName;
      var sOrderTypeDesc = sOrderTypeName ? (sKey + " · " + sOrderTypeName) : sKey;
      if (!sOrderTypeName) {
        if (sKey === "ZOR") {
          sOrderTypeName = this.getText("orderTypeZORName");
          sOrderTypeDesc = this.getText("orderTypeZORDesc");
        } else if (sKey === "ZDL") {
          sOrderTypeName = this.getText("orderTypeZDLName");
          sOrderTypeDesc = this.getText("orderTypeZDLDesc");
        } else if (sKey === "ZSP") {
          sOrderTypeName = this.getText("orderTypeZSPName");
          sOrderTypeDesc = this.getText("orderTypeZSPDesc");
        }
      }

      oAppState.setProperty("/orderHeader/orderType", sKey);
      oAppState.setProperty("/orderHeader/orderTypeName", sOrderTypeName);
      oAppState.setProperty("/orderHeader/orderTypeDesc", sOrderTypeDesc);
      oAppState.setProperty("/review/orderDetails/salesOrderType", sOrderTypeName ? (sKey + " - " + sOrderTypeName) : sKey);

      this._loadPayeeSetByDocType(sKey);
      this._updateOrderTypeStepValidation();

      // Refresh item categories for existing cart items using the updated order type
      var aCart = oAppState.getProperty("/cart") || [];
      for (var i = 0; i < aCart.length; i++) {
        this._loadItemCategoriesForCartItem(aCart[i], aCart[i].articleId, aCart[i].site || this._getResolvedSite(aCart[i].articleId), sKey, !!aCart[i].isValueAdd);
      }
    },

    onTvLicenseTypeChange: function (oEvent) {
      var oItem = oEvent.getParameter("selectedItem");
      var sKey = oItem ? (oItem.getKey() || "").trim() : "";
      var sText = (sKey === "00") ? "" : (oItem ? (oItem.getText() || "").trim() : "");
      var sEffectiveKey = (sKey === "00") ? "" : sKey;
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/orderHeader/tvLicenseType", sKey);
      oAppState.setProperty("/orderHeader/tvLicenseTypeText", sText);
      oAppState.setProperty("/review/shippingDetails/tvLicenseType", sText || sEffectiveKey);
      this._syncTvLicenseState();
      this._applyWizardNextButtonText("stepOrderType");
      if (sEffectiveKey) {
        MessageToast.show(this.getText("tvLicenseTypeToast", [sText || sEffectiveKey]));
      }
    },

    onSelectOrderTypeZOR: function () {
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/orderHeader/orderType", "ZOR");
      oAppState.setProperty("/orderHeader/orderTypeName", this.getText("orderTypeZORName"));
      oAppState.setProperty("/orderHeader/orderTypeDesc", this.getText("orderTypeZORDesc"));
    },

    onSelectOrderTypeZDL: function () {
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/orderHeader/orderType", "ZDL");
      oAppState.setProperty("/orderHeader/orderTypeName", this.getText("orderTypeZDLName"));
      oAppState.setProperty("/orderHeader/orderTypeDesc", this.getText("orderTypeZDLDesc"));
    },

    onSelectOrderTypeZSP: function () {
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/orderHeader/orderType", "ZSP");
      oAppState.setProperty("/orderHeader/orderTypeName", this.getText("orderTypeZSPName"));
      oAppState.setProperty("/orderHeader/orderTypeDesc", this.getText("orderTypeZSPDesc"));
    },

    // ========================================================
    // STEP 5: PRODUCTS & CART
    // ========================================================
    onLiveSearchProducts: function () {
      this._applyProductFilters();
    },

    onCategoryFilterChange: function () {
      this._applyProductFilters();
    },

    _applyProductFilters: function () {
      var oWizardModel = this.getView().getModel("wizardModel");
      var sQuery = (oWizardModel.getProperty("/productSearchQuery") || "").trim();
      var sCategory = oWizardModel.getProperty("/selectedCategory");
      var aFilters = [];

      if (sQuery) {
        aFilters.push(new Filter({
          filters: [
            new Filter("name", FilterOperator.Contains, sQuery),
            new Filter("articleId", FilterOperator.Contains, sQuery)
          ],
          and: false
        }));
      }

      if (sCategory && sCategory !== "All") {
        aFilters.push(new Filter("category", FilterOperator.EQ, sCategory));
      }
    },

    _getSalesOrderManageODataModel: function () {
      var oModel = this.getView().getModel("ZSD_SALESORDER_MANAGE_SRV") ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZSD_SALESORDER_MANAGE_SRV")) ||
                   this.getView().getModel("articleOData") ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("articleOData")) ||
                   sap.ui.getCore().getModel("ZSD_SALESORDER_MANAGE_SRV") ||
                   sap.ui.getCore().getModel("articleOData");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZSD_SALESORDER_MANAGE_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        this.getView().setModel(oModel, "ZSD_SALESORDER_MANAGE_SRV");
        this.getView().setModel(oModel, "articleOData");
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZSD_SALESORDER_MANAGE_SRV");
          this.getOwnerComponent().setModel(oModel, "articleOData");
        }
      }
      return oModel;
    },

    _getArticleODataModel: function () {
      return this._getSalesOrderManageODataModel();
    },

    _loadArticleListFromOData: function (sSearchTerm, fnCallback) {
      var oView = this.getView();
      var oArtListModel = oView.getModel("artList") || this.getModel("artList");
      if (!oArtListModel) {
        oArtListModel = new JSONModel({ results: [] });
        oView.setModel(oArtListModel, "artList");
        this.setModel(oArtListModel, "artList");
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

      // Build filters array from filterModel
      var aFilters = [];
      aFilters.push(new Filter("search", FilterOperator.EQ, sSearch));
      var sUserId = (oFilterModel.getProperty("/userId") || "").trim();
      if (sUserId) {
        aFilters.push(new Filter("userId", FilterOperator.EQ, sUserId));
      }
      var oAppState = this.getModel("appState");
      var sSite = (oFilterModel.getProperty("/site") || "").trim();
      var sBaseSite = sSite ? sSite.split("|")[0].trim() : "";
      var sSalesOrdType = (oAppState && oAppState.getProperty("/orderHeader/orderType") || "").trim();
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

      // Make backend OData read call to ZSD_SALESORDER_MANAGE_SRV /ArticleListSet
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

    _renumberCartItems: function (aCart) {
      if (!Array.isArray(aCart)) {
        return aCart;
      }
      var mOldToNew = {};
      for (var i = 0; i < aCart.length; i++) {
        var sOldItem = aCart[i].item;
        var nNewItem = (i + 1) * 10;
        var sNewItem = String(nNewItem);
        if (sOldItem && !mOldToNew[sOldItem]) {
          mOldToNew[sOldItem] = sNewItem;
        }
        aCart[i]._pendingNewItem = sNewItem;
        aCart[i]._pendingNewLine = i + 1;
      }
      for (var j = 0; j < aCart.length; j++) {
        if (aCart[j].parentItem && mOldToNew[aCart[j].parentItem]) {
          aCart[j].parentItem = mOldToNew[aCart[j].parentItem];
        }
        aCart[j].item = aCart[j]._pendingNewItem;
        aCart[j].itemLine = aCart[j]._pendingNewLine;
        delete aCart[j]._pendingNewItem;
        delete aCart[j]._pendingNewLine;
      }
      return aCart;
    },

    _loadSiteValueHelp: function (fnCallback) {
      var oODataModel = this._getSalesOrderManageODataModel();
      var oFilterModel = this.getView() && this.getView().getModel("filterModel");
      var oAppState = this.getModel("appState");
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

    _loadOrgStructSet: function (bForceRefresh) {
      if (this._oOrgStructLoadPromise && !bForceRefresh) {
        return this._oOrgStructLoadPromise;
      }

      var oODataModel = this._getSalesOrderManageODataModel();
      var that = this;
      this._bOrgStructLoaded = false;
      this._bOrgStructLoadError = false;

      this._oOrgStructLoadPromise = new Promise(function (resolve) {
        if (!oODataModel || typeof oODataModel.read !== "function") {
          that._aOrgStruct = [];
          that._bOrgStructLoaded = false;
          that._bOrgStructLoadError = true;
          resolve([]);
          return;
        }
        oODataModel.read("/orgstructSet", {
          success: function (oData) {
            var aResults = (oData && oData.results)
              ? oData.results
              : (Array.isArray(oData) ? oData : []);
            that._aOrgStruct = aResults;
            that._bOrgStructLoaded = true;
            that._bOrgStructLoadError = false;

            var oAppState = that.getModel("appState");
            if (oAppState) {
              oAppState.setProperty("/orgStructList", aResults);
            }
            resolve(aResults);
          },
          error: function () {
            that._aOrgStruct = that._aOrgStruct || [];
            that._bOrgStructLoaded = false;
            that._bOrgStructLoadError = true;
            resolve(that._aOrgStruct);
          }
        });
      });

      return this._oOrgStructLoadPromise;
    },

    _getOrgStructFields: function (aOrderItems, sDefaultSite) {
      var oAppState = this.getModel("appState");
      var aOrgList = (this._aOrgStruct && this._aOrgStruct.length)
        ? this._aOrgStruct
        : ((oAppState && oAppState.getProperty("/orgStructList")) || []);

      if (!aOrgList || !aOrgList.length) {
        return {
          SalesOrganization: "",
          DistributionChannel: "",
          Division: ""
        };
      }

      var aCandidateSites = [];
      if (Array.isArray(aOrderItems)) {
        aOrderItems.forEach(function (oItem) {
          var sItemSite = String((oItem && (oItem.origSite || oItem.site || oItem.Site || oItem.delsite)) || "").trim().toUpperCase();
          if (sItemSite && aCandidateSites.indexOf(sItemSite) === -1) {
            aCandidateSites.push(sItemSite);
          }
        });
      }
      var sFallbackSite = String(sDefaultSite || "").trim().toUpperCase();
      if (sFallbackSite && aCandidateSites.indexOf(sFallbackSite) === -1) {
        aCandidateSites.push(sFallbackSite);
      }

      var oMatchedOrg = null;
      for (var i = 0; i < aCandidateSites.length && !oMatchedOrg; i++) {
        var sSiteKey = aCandidateSites[i];
        for (var j = 0; j < aOrgList.length; j++) {
          var oRow = aOrgList[j];
          var sRowSite = String((oRow && (oRow.Site !== undefined ? oRow.Site : oRow.site)) || "").trim().toUpperCase();
          if (sRowSite && sRowSite === sSiteKey) {
            oMatchedOrg = oRow;
            break;
          }
        }
      }

      if (!oMatchedOrg) {
        oMatchedOrg = aOrgList[0];
      }

      var sSalesOrg = String((oMatchedOrg && (oMatchedOrg.Salesorg !== undefined ? oMatchedOrg.Salesorg : (oMatchedOrg.salesorg || oMatchedOrg.SalesOrg || ""))) || "").trim().slice(0, 4);
      var sDistribution = String((oMatchedOrg && (oMatchedOrg.Distribution !== undefined ? oMatchedOrg.Distribution : (oMatchedOrg.distribution || oMatchedOrg.DistChannel || ""))) || "").trim().slice(0, 2);
      var sDivision = String((oMatchedOrg && (oMatchedOrg.Division !== undefined ? oMatchedOrg.Division : (oMatchedOrg.division || ""))) || "").trim().slice(0, 2);

      return {
        SalesOrganization: sSalesOrg,
        DistributionChannel: sDistribution,
        Division: sDivision
      };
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

        var oAppState = that.getModel("appState");
        if (oAppState) {
          oAppState.setProperty("/salesPersons", aResults);
          var aCart = oAppState.getProperty("/cart") || [];
          var bUpdatedErr = false;
          aCart.forEach(function (oCartItem) {
            if (!oCartItem) {
              return;
            }
            var sSpId = String(oCartItem.salesPersonId || "").trim();
            if (sSpId) {
              var sErr = that._validateSalesPersonIdValue(sSpId);
              if (oCartItem.salesPersonIdError !== sErr) {
                oCartItem.salesPersonIdError = sErr;
                bUpdatedErr = true;
              }
            }
          });
          if (bUpdatedErr) {
            oAppState.setProperty("/cart", aCart);
          }
        }
        that._updateProductsStepValidation();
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

    _validateSalesPersonIdValue: function (sVal) {
      var sTrimmed = String(sVal || "").trim();
      if (!sTrimmed) {
        return this.getText("salesPersonIdRequiredError");
      }
      if (!/^\d{1,6}$/.test(sTrimmed)) {
        return this.getText("salesPersonIdNumericError");
      }
      if (this._bSalesPersonsLoaded && !this._bSalesPersonsLoadError) {
        var oFound = this._findSalesPersonRecord(sTrimmed);
        if (!oFound) {
          return this.getText("salesPersonIdNotFoundError");
        }
      }
      return "";
    },

    _getResolvedSite: function (sArticle) {
      var oAppState = this.getModel("appState");
      var aSites = (oAppState && oAppState.getProperty("/sites")) || [];
      if (sArticle && Array.isArray(aSites)) {
        for (var i = 0; i < aSites.length; i++) {
          if (aSites[i] && aSites[i].Article === sArticle && aSites[i].Site) {
            return aSites[i].Site;
          }
        }
      }
      var oFilterModel = this.getView() && this.getView().getModel("filterModel");
      var sFilterSite = oFilterModel && oFilterModel.getProperty("/site");
      if (sFilterSite) {
        return sFilterSite;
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

    _getItemCategory: function (artNumber, site, productType, fnCallback) {
      var sPrdType = productType || "ZOR";
      var sSite = site || this._getResolvedSite(artNumber);
      // var sCurrentDocType = String(oAppState.getProperty("/orderHeader/orderType")).trim();
      // sSite = sSite|sCurrentDocType;
      var aFilters = [
        new Filter("articleNumber", FilterOperator.EQ, artNumber),
        new Filter("site", FilterOperator.EQ, sSite),
        new Filter("prd", FilterOperator.EQ, sPrdType)
      ];

      var oODataModel = this._getSalesOrderManageODataModel();
      var that = this;
      try {
        // Read ItemCategorySet from ZSD_SALESORDER_MANAGE_SRV
        oODataModel.read("/ItemCategorySet", {
          filters: aFilters,
          success: function (oData) {
            var aResults = (oData && oData.results) ? oData.results : [];
            if (typeof fnCallback === "function") {
              fnCallback(aResults);
            }
          },
          error: function (err) {
            that._showBackendError(err, that.getText("itemCategoryErrorTitle"));
            if (typeof fnCallback === "function") {
              fnCallback([]);
            }
          }
        });
      } catch (e) {
        this._showBackendError(e, this.getText("itemCategoryErrorTitle"));
        if (typeof fnCallback === "function") {
          fnCallback([]);
        }
      }

      return [];
    },

    _loadItemCategoriesForCartItem: function (oCartItem, sArtNum, sSite, sOrderType, bIsAddon) {
      if (!oCartItem || !sArtNum) {
        return;
      }
      var oAppState = this.getModel("appState");
      var that = this;
      this._getItemCategory(sArtNum, sSite, sOrderType, function (aResults) {
        if (Array.isArray(aResults)) {
          if (oCartItem.tvlic === "Y" && oCartItem.itemCat) {
            if (!aResults.some(function (cat) { return cat.pstyv === oCartItem.itemCat; })) {
              aResults = [{ pstyv: oCartItem.itemCat, text: that.getText("tvLicenseLabel") }].concat(aResults);
            }
          }
          oCartItem.itemCategories = aResults;
          if (aResults.length > 0) {
            var bCurrentValid = aResults.some(function (cat) {
              return cat.pstyv === oCartItem.itemCat;
            });
            if (!bCurrentValid) {
              var sPickedCat = (bIsAddon && aResults[2]) ? aResults[2].pstyv : aResults[0].pstyv;
              oCartItem.itemCat = sPickedCat;
              oCartItem.itemCatagory = sPickedCat;
            }
          }
          if (oAppState) {
            oAppState.refresh(true);
          }
          that.updateCartSourcingEvaluation();
        }
      });
    },


    _openTvLicenseDialog: function (sArtNum, sSiteCode) {
      var oView = this.getView();
      var oAppState = this.getModel("appState");
      var sExistingKey = (oAppState && oAppState.getProperty("/orderHeader/tvLicenseType")) || "";
      var sResolvedSite = sSiteCode || this._getResolvedSite(sArtNum) || "";

      var oDialogModel = oView.getModel("tvLicenseDialogModel");
      if (!oDialogModel) {
        oDialogModel = new JSONModel({
          articleId: sArtNum || "",
          siteCode: sResolvedSite,
          selectedKey: sExistingKey,
          resolvedRecord: null
        });
        oView.setModel(oDialogModel, "tvLicenseDialogModel");
      } else {
        oDialogModel.setProperty("/articleId", sArtNum || "");
        oDialogModel.setProperty("/siteCode", sResolvedSite);
        oDialogModel.setProperty("/selectedKey", sExistingKey);
        oDialogModel.setProperty("/resolvedRecord", null);
      }

      var fnResetSelectState = function () {
        var oPopupSelect = Fragment.byId(oView.getId(), "selPopupTvLicenseType");
        if (oPopupSelect) {
          oPopupSelect.setValueState("None");
        }
      };

      var oExistingDialog = Fragment.byId(oView.getId(), "tvLicenseDialog");
      if (oExistingDialog) {
        fnResetSelectState();
        oExistingDialog.open();
        return;
      }

      var that = this;
      if (!this._pTvLicenseDialog) {
        this._pTvLicenseDialog = Fragment.load({
          id: oView.getId(),
          name: "sap.ui.salesorder.store.view.fragments.TvLicenseDialog",
          controller: this
        }).then(function (oDialog) {
          oView.addDependent(oDialog);
          return oDialog;
        }).catch(function (oErr) {
          that._pTvLicenseDialog = null;
          console.error("Error loading TvLicenseDialog:", oErr);
          MessageToast.show(that.getText("tvLicenseDialogOpenErrorToast"));
        });
      }

      if (this._pTvLicenseDialog) {
        this._pTvLicenseDialog.then(function (oDialog) {
          if (oDialog) {
            fnResetSelectState();
            oDialog.open();
          }
        });
      }
    },

    onPopupTvLicenseChange: function (oEvent) {
      var oSelect = oEvent && oEvent.getSource && oEvent.getSource();
      if (oSelect) {
        oSelect.setValueState("None");
      }
      var oSelectedItem = (oEvent && oEvent.getParameter && oEvent.getParameter("selectedItem")) || (oSelect && oSelect.getSelectedItem && oSelect.getSelectedItem());
      var sKey = oSelectedItem ? (oSelectedItem.getKey() || "").trim() : (oSelect ? (oSelect.getSelectedKey() || "").trim() : "");
      if (!sKey) {
        return;
      }

      var oView = this.getView();
      var oDialogModel = oView.getModel("tvLicenseDialogModel");
      var sSiteCode = (oDialogModel && oDialogModel.getProperty("/siteCode")) || this._getResolvedSite() || "";
      var sText = (sKey === "00") ? "" : (oSelectedItem ? (oSelectedItem.getText() || "").trim() : sKey);
      var oTvCtx = oSelectedItem && oSelectedItem.getBindingContext && oSelectedItem.getBindingContext("ZSD_SALESORDER_MANAGE_SRV");
      var oTvLicRecord = oTvCtx ? oTvCtx.getObject() : null;

      if (oDialogModel) {
        oDialogModel.setProperty("/selectedKey", sKey);
        oDialogModel.setProperty("/resolvedRecord", null);
      }

      var oAppState = this.getModel("appState");
      if (oAppState) {
        oAppState.setProperty("/orderHeader/tvLicenseType", sKey);
        oAppState.setProperty("/orderHeader/tvLicenseTypeText", sText);
        oAppState.setProperty("/review/shippingDetails/tvLicenseType", sKey === "00" ? "" : (sText || sKey));
      }
      this._syncTvLicenseState();
      this._getTvLicenseArticles(sKey, oTvLicRecord, sSiteCode);
    },

    onConfirmTvLicenseDialog: function () {
      var oView = this.getView();
      var oSelect = Fragment.byId(oView.getId(), "selPopupTvLicenseType");
      var oDialogModel = oView.getModel("tvLicenseDialogModel");
      var sKey = oSelect ? (oSelect.getSelectedKey() || "").trim() : ((oDialogModel && oDialogModel.getProperty("/selectedKey")) || "").trim();

      if (!sKey) {
        if (oSelect) {
          oSelect.setValueState("Error");
          oSelect.setValueStateText(this.getText("selectTvLicenseErrorText"));
        }
        MessageToast.show(this.getText("selectTvLicenseErrorText"));
        return;
      }

      var oSelectedItem = oSelect ? oSelect.getSelectedItem() : null;
      var sText = (sKey === "00") ? "" : (oSelectedItem ? (oSelectedItem.getText() || "").trim() : sKey);
      var oTvCtx = oSelectedItem && oSelectedItem.getBindingContext && oSelectedItem.getBindingContext("ZSD_SALESORDER_MANAGE_SRV");
      var oTvLicRecord = oTvCtx ? oTvCtx.getObject() : null;
      var sSiteCode = (oDialogModel && oDialogModel.getProperty("/siteCode")) || this._getResolvedSite() || "";

      var oAppState = this.getModel("appState");
      if (oAppState) {
        oAppState.setProperty("/orderHeader/tvLicenseType", sKey);
        oAppState.setProperty("/orderHeader/tvLicenseTypeText", sText);
        oAppState.setProperty("/review/shippingDetails/tvLicenseType", sKey === "00" ? "" : (sText || sKey));
      }
      this._syncTvLicenseState();

      var oResolved = oDialogModel && oDialogModel.getProperty("/resolvedRecord");
      if (oResolved && String(oResolved.tvLicenseType || "").trim() === sKey && oResolved.artNumber) {
        this._upsertTvLicenseCartItem(oResolved, sKey, sSiteCode);
        this.onCancelTvLicenseDialog();
        return;
      }

      this._getTvLicenseArticles(sKey, oTvLicRecord, sSiteCode, function () {
        this.onCancelTvLicenseDialog();
      }.bind(this));
    },

    onCancelTvLicenseDialog: function () {
      var oDialog = Fragment.byId(this.getView().getId(), "tvLicenseDialog");
      if (oDialog) {
        oDialog.close();
      } else if (this._pTvLicenseDialog) {
        this._pTvLicenseDialog.then(function (oLoadedDialog) {
          if (oLoadedDialog) {
            oLoadedDialog.close();
          }
        });
      }
    },

    _upsertTvLicenseCartItem: function (oData, sType, sSiteCode) {
      if (!oData) {
        return;
      }
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return;
      }
      var aCart = oAppState.getProperty("/cart") || [];
      var sOrderType = (oAppState.getProperty("/orderHeader/orderType") || "ZOR").trim();
      var sSite = String(oData.siteCode || sSiteCode || this._getResolvedSite() || "").trim();

      var fPrice = parseFloat(
        oData.nettPrice !== undefined && oData.nettPrice !== null && String(oData.nettPrice).trim() !== ""
          ? oData.nettPrice
          : 0
      );
      if (isNaN(fPrice)) {
        fPrice = 0;
      }
      var sTvArt = String(oData.artNumber || "").trim();
      var sTvDesc = String(oData.description || "").trim();
      var sTvCat = String(oData.ItemCatagory || "").trim();
      var sEffectiveType = String(oData.tvLicenseType ||  "").trim();

      // Update existing TV license line item if already present in cart
      var oExistingTvItem = null;
      for (var i = 0; i < aCart.length; i++) {
        if (aCart[i].tvlic === "Y") {
          oExistingTvItem = aCart[i];
          break;
        }
      }

      if (oExistingTvItem) {
        oExistingTvItem.articleId = sTvArt;
        oExistingTvItem.artnumber = sTvArt;
        oExistingTvItem.description = sTvDesc;
        oExistingTvItem.name = sTvDesc;
        oExistingTvItem.pricePerUnit = fPrice;
        oExistingTvItem.netPrice = fPrice;
        oExistingTvItem.unitprice = fPrice;
        oExistingTvItem.origNettPrice = fPrice;
        oExistingTvItem.itemPrice = +(Number(oExistingTvItem.qty || 1) * fPrice).toFixed(2);
        oExistingTvItem.netValue = oExistingTvItem.itemPrice;
        oExistingTvItem.site = sSite;
        oExistingTvItem.delsite = sSite;
        oExistingTvItem.itemCat = sTvCat;
        oExistingTvItem.itemCatagory = sTvCat;
        oExistingTvItem.itemCategories = sTvCat ? [{ pstyv: sTvCat, text: this.getText("tvLicenseLabel") }] : [];
        oExistingTvItem.tvLicenseType = sEffectiveType;
        oAppState.setProperty("/cart", aCart);
        oAppState.refresh(true);
        this._loadItemCategoriesForCartItem(oExistingTvItem, sTvArt, sSite, sOrderType, false);
        this.recalculateTotals();
        this.updateCartSourcingEvaluation();
        this._updateProductsStepValidation();
        MessageToast.show(this.getText("tvLicenseAddedToast", [sTvArt]));
        return;
      }

      var nItemNo = (aCart.length + 1) * 10;
      var oTvItem = {
        item: String(nItemNo),
        itemLine: nItemNo / 10,
        articleId: sTvArt,
        artnumber: sTvArt,
        description: sTvDesc,
        name: sTvDesc,
        targetQty: 1,
        qty: 1,
        um: "EA",
        pricePerUnit: fPrice,
        netPrice: fPrice,
        unitprice: fPrice,
        origNettPrice: fPrice,
        itemPrice: fPrice,
        netValue: fPrice,
        salesPersonId: "",
        salesPerson: "",
        site: sSite,
        delsite: sSite,
        itemCat: sTvCat,
        itemCatagory: sTvCat,
        itemCategories: sTvCat ? [{ pstyv: sTvCat, text: this.getText("tvLicenseLabel") }] : [],
        extendedGuarantee: "-",
        rejReason: "",
        rejReasons: [],
        discountPct: 0,
        hasCondition: false,
        conditionText: "",
        overRideCond: "",
        overRideEnabled: false,
        priceOverride: "",
        serNoReq: "N",
        serialized: "N",
        tvLicReq: "N",
        tvLicenseType: sEffectiveType,
        addOnEnabled: false,
        linkMainArt: false,
        egp: "N",
        tvlic: "Y",
        isSubItem: false,
        isValueAdd: false,
        articleStatus: "NLAG",
        sourcingIdentifier: this.getText("sourcingTvLicenseIdentifier"),
        sourcingCode: "NLAG"
      };

      aCart.push(oTvItem);
      this._renumberCartItems(aCart);
      oAppState.setProperty("/cart", aCart);
      oAppState.setProperty("/cartCount", aCart.length);
      this._loadItemCategoriesForCartItem(oTvItem, sTvArt, sSite, sOrderType, false);
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      this._updateProductsStepValidation();
      MessageToast.show(this.getText("tvLicenseAddedToast", [sTvArt]));
    },

    _getTvLicenseArticles: function (sType, oFallbackRecord, sSiteOverride, fnDone) {
      var oAppState = this.getModel("appState");
      var sSite = String(sSiteOverride || this._getResolvedSite() || "").trim();
      var sOrderType = String((oAppState && oAppState.getProperty("/orderHeader/orderType")) || "ZOR").trim();
      var sSelectedType = String(sType || "").trim();

      var oODataModel = this._getSalesOrderManageODataModel();
      var sKeyPath = "/TvLicenseSet(salesOrderType='" + encodeURIComponent(sOrderType) + "',tvLicenseType='" + encodeURIComponent(sSelectedType) + "',siteCode='" + encodeURIComponent(sSite) + "')";
      var oDialogModel = this.getView().getModel("tvLicenseDialogModel");
      var that = this;

      var fnApplyResult = function (oRecord) {
        if (!oRecord) {
          return;
        }
        if (oDialogModel) {
          oDialogModel.setProperty("/resolvedRecord", oRecord);
        }
        that._upsertTvLicenseCartItem(oRecord, sSelectedType, sSite);
        if (typeof fnDone === "function") {
          fnDone(oRecord);
        }
      };

      try {
        oODataModel.read(sKeyPath, {
          success: function (oResult) {
            var oData = null;
            if (oResult && oResult.artNumber) {
              oData = oResult;
            } else if (oResult && oResult.d && oResult.d.artNumber) {
              oData = oResult.d;
            } else if (oResult && oResult.results && oResult.results.length > 0) {
              var sTargetType = sSelectedType.toLowerCase();
              oData = oResult.results.find(function (oRec) {
                return String(oRec.tvLicenseType || "").trim().toLowerCase() === sTargetType;
              }) || oResult.results[0];
            }
            if (!oData && oFallbackRecord && (oFallbackRecord.artNumber || oFallbackRecord.tvLicenseType)) {
              oData = oFallbackRecord;
            }
            fnApplyResult(oData);
          },
          error: function (err) {
            if (oFallbackRecord && oFallbackRecord.artNumber) {
              fnApplyResult(oFallbackRecord);
              return;
            }
            that._showBackendError(err, that.getText("tvLicenseErrorTitle"));
          }
        });
      } catch (e) {
        if (oFallbackRecord && oFallbackRecord.artNumber) {
          fnApplyResult(oFallbackRecord);
          return;
        }
        this._showBackendError(e, this.getText("tvLicenseErrorTitle"));
      }
    },

    onOpenAddArticleDialog: function () {
      var oView = this.getView();
      var that = this;

      this.getView().getModel("wizardModel").setProperty("/productSearchQuery", "");

      var oFilterModel = oView.getModel("filterModel");
      if (oFilterModel) {
        oFilterModel.setProperty("/search", "");
      }

      var oArtListModel = oView.getModel("artList") || this.getModel("artList");
      if (!oArtListModel) {
        oArtListModel = new JSONModel({ results: [] });
        oView.setModel(oArtListModel, "artList");
        this.setModel(oArtListModel, "artList");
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
        var oProduct = oListItem.getBindingContext("artList") ? oListItem.getBindingContext("artList").getObject() : (oListItem.getBindingContext("products") ? oListItem.getBindingContext("products").getObject() : oListItem.getBindingContext().getObject());
        this._addProductObjectToCart(oProduct);
      }
      if (oTable && oTable.removeSelections) {
        oTable.removeSelections(true);
      }
    },

    onAddProductToCartDirect: function (oEvent) {
      var oButton = oEvent.getSource();
      var oProduct = oButton.getBindingContext("artList") ? oButton.getBindingContext("artList").getObject() : (oButton.getBindingContext("products") ? oButton.getBindingContext("products").getObject() : oButton.getBindingContext().getObject());
      this._addProductObjectToCart(oProduct);
      var oTable = Fragment.byId(this.getView().getId(), "selectProductTable");
      if (oTable && oTable.removeSelections) {
        oTable.removeSelections(true);
      }
    },

    _addProductObjectToCart: function (oProduct) {
      if (!oProduct) return;
      var oAppState = this.getModel("appState");
      var aCart = oAppState.getProperty("/cart") || [];
      var nSelectedQty = 0;

      var sArtNum = oProduct.articleNumber || oProduct.articleId;
      var sDesc = oProduct.description || oProduct.name;
      var sSite = oProduct.site || oProduct.articleSite || this._getResolvedSite(sArtNum);
      var fPrice = parseFloat(oProduct.priceVat || oProduct.priceGross || oProduct.price || 0);
      var sSerNoReq = oProduct.serNoReq || "N";
      var sTvLicReq = oProduct.tvLicReq || "N";
      var sAddons = oProduct.addons || "";

      // Store Add-ons in oAddons model for Value-Add popup
      var oAddons = sap.ui.getCore().getModel("oAddons") || this.getModel("oAddons");
      var bHasAddons = false;
      if (sAddons && sAddons.trim().length > 0) {
        try {
          var aParsedAddons = typeof sAddons === "string" ? JSON.parse(sAddons) : sAddons;
          if (Array.isArray(aParsedAddons) && aParsedAddons.length > 0) {
            bHasAddons = true;
            if (oAddons) {
              var aMappedAddons = aParsedAddons.map(function (it) {
                return {
                  mainArtnr: sArtNum,
                  artNr: it.artNr || it.addonArticle,
                  desc: it.desc || it.description,
                  price: it.price
                };
              });
              oAddons.setProperty("/" + sArtNum, aMappedAddons);
            }
          }
        } catch (e) {
          console.warn("Could not parse addons JSON for " + sArtNum, e);
        }
      }

      var sOrderType = oAppState.getProperty("/orderHeader/orderType") || "ZOR";
      var sItemCat = oProduct.ItemCatagory || oProduct.itemCat || "";

      var oExisting = null;
      for (var i = 0; i < aCart.length; i++) {
        if ((aCart[i].articleId === sArtNum || aCart[i].artnumber === sArtNum) && !aCart[i].isSubItem && aCart[i].site === sSite) {
          oExisting = aCart[i];
          break;
        }
      }

      if (oExisting) {
        oExisting.qty += nSelectedQty;
        oExisting.targetQty = oExisting.qty;
        oExisting.itemPrice = +(oExisting.qty * oExisting.netPrice).toFixed(2);
        oExisting.netValue = oExisting.itemPrice;
        if (sTvLicReq === "Y") {
          oExisting.tvLicenseType = oAppState.getProperty("/orderHeader/tvLicenseType") || "";
        }
        if ((oProduct.sourcing !== undefined || oProduct.Sourcing !== undefined) && (oExisting.sourcing === undefined || oExisting.sourcing === null)) {
          oExisting.sourcing = String(oProduct.sourcing !== undefined ? oProduct.sourcing : oProduct.Sourcing).trim().toUpperCase();
        }
      } else {
        var nItemNo = (aCart.length + 1) * 10;
        var sSelectedTvLicense = sTvLicReq === "Y" ? (oAppState.getProperty("/orderHeader/tvLicenseType") || "") : "";
        var oNewItem = {
          item: String(nItemNo),
          itemLine: nItemNo / 10,
          articleId: sArtNum,
          artnumber: sArtNum,
          targetQty: nSelectedQty,
          qty: nSelectedQty,
          um: "EA",
          description: sDesc,
          name: sDesc,
          productNo: "PRD-" + sArtNum,
          valueAdds: bHasAddons ? this.getText("valueAddsAvailable") : "-",
          pricePerUnit: fPrice,
          netPrice: fPrice,
          unitprice: fPrice,
          origNettPrice: fPrice,
          itemPrice: +(nSelectedQty * fPrice).toFixed(2),
          netValue: +(nSelectedQty * fPrice).toFixed(2),
          salesPersonId: "",
          salesPerson: "",
          site: sSite,
          delsite: sSite,
          itemCat: sItemCat,
          itemCatagory: sItemCat,
          itemCategories: [],
          extendedGuarantee: "-",
          rejReason: "",
          rejReasons: [],
          discountPct: 0,
          hasCondition: false,
          conditionText: "",
          overRideCond: "",
          overRideEnabled: true,
          priceOverride: "",
          serNoReq: sSerNoReq,
          serialized: sSerNoReq,
          tvLicReq: sTvLicReq,
          tvLicenseType: sSelectedTvLicense,
          addons: sAddons,
          addOnEnabled: bHasAddons,
          linkMainArt: false,
          egp: "N",
          tvlic: "N",
          isSubItem: false,
          isValueAdd: false,
          // Sourcing identifiers and properties
          status: (oProduct.status !== undefined ? String(oProduct.status).trim() : (oProduct.Status !== undefined ? String(oProduct.Status).trim() : undefined)),
          articleStatus: (oProduct.status !== undefined && String(oProduct.status).trim() !== "" ? String(oProduct.status).trim() : (oProduct.Status !== undefined && String(oProduct.Status).trim() !== "" ? String(oProduct.Status).trim() : (oProduct.articleStatus || "M"))),
          sourcing: (oProduct.sourcing !== undefined ? String(oProduct.sourcing).trim().toUpperCase() : (oProduct.Sourcing !== undefined ? String(oProduct.Sourcing).trim().toUpperCase() : undefined)),
          origSite: sSite,
          sourcingIdentifier: oProduct.sourcingIdentifier || this.getText("sourcingStatusMIdentifier"),
          sourcingCode: oProduct.sourcingCode || "CND_FULL",
          availableQty: (!isNaN(parseInt(oProduct.articleAvailQty, 10)) ? parseInt(oProduct.articleAvailQty, 10) : (oProduct.stock !== undefined ? oProduct.stock : 10)),
          stock: (!isNaN(parseInt(oProduct.inStock, 10)) ? parseInt(oProduct.inStock, 10) : (!isNaN(parseInt(oProduct.articleAvailQty, 10)) ? parseInt(oProduct.articleAvailQty, 10) : (oProduct.stock !== undefined ? oProduct.stock : 10))),
          baseDC: oProduct.baseDC || "QL30",
          oaaSource: oProduct.oaaSource || "DC M001",
          shippingPoint: oProduct.shippingPoint || "SP-01",
          sourcingRuleDescription: oProduct.sourcingRuleDescription || ""
        };
        aCart.push(oNewItem);
        this._renumberCartItems(aCart);
        if (sSite) {
          this._loadItemCategoriesForCartItem(oNewItem, sArtNum, sSite, sOrderType, false);
        } else {
          var thatAdd = this;
          this._loadSiteValueHelp(function () {
            var sResolvedSite = thatAdd._getResolvedSite(sArtNum);
            if (sResolvedSite) {
              oNewItem.site = sResolvedSite;
              oNewItem.delsite = sResolvedSite;
              oAppState.refresh(true);
              thatAdd._loadItemCategoriesForCartItem(oNewItem, sArtNum, sResolvedSite, sOrderType, false);
            }
          });
        }
      }

      oAppState.setProperty("/cart", aCart);
      oAppState.setProperty("/cartCount", aCart.length);
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      this._syncTvLicenseState();
      this._applyWizardNextButtonText("stepProducts");

      // Close dialog immediately upon selection
      this.onCloseAddArticleDialog();

      MessageToast.show(this.getText("addedArticleToCartToast", [sDesc, sArtNum]));

      if (String(sTvLicReq || "").toUpperCase() === "Y") {
        this._openTvLicenseDialog(sArtNum, sSite);
      }
    },

    onTargetQtyLiveChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var oContext = oInput.getBindingContext("appState");
      var oItem = oContext && oContext.getObject();
      if (!oItem || oItem.isValueAdd || oItem.isSubItem) {
        return;
      }

      var sRaw = oEvent.getParameter("value");
      if (sRaw === undefined) {
        sRaw = oInput.getValue();
      }
      var sDigits = String(sRaw || "").replace(/\D/g, "").slice(0, 4);
      if (sDigits !== String(sRaw || "")) {
        oInput.setValue(sDigits);
      }

      if (!sDigits) {
        return;
      }

      var nQty = parseInt(sDigits, 10);
      if (!nQty || nQty < 1) {
        return;
      }
      if (nQty > 9999) {
        nQty = 9999;
      }

      var oAppState = oContext.getModel();
      var sPath = oContext.getPath();
      oItem.qty = nQty;
      oItem.targetQty = nQty;

      var fLineGross = nQty * (oItem.netPrice || 0);
      var fLineDiscount = oItem.discountPct > 0 ? fLineGross * (oItem.discountPct / 100) : 0;
      var fLineNet = +(fLineGross - fLineDiscount).toFixed(2);
      oAppState.setProperty(sPath + "/netValue", fLineNet);
      oAppState.setProperty(sPath + "/itemPrice", fLineNet);

      var aCart = oAppState.getProperty("/cart") || [];
      var fGrossSum = 0;
      var fDiscountSum = 0;
      aCart.forEach(function (item) {
        if ((item.isSubItem || item.isValueAdd) && item.parentItem === oItem.item) {
          item.qty = 1;
          item.targetQty = 1;
        }
        var nItemQty = Number(item.qty || item.targetQty || 1);
        var fGross = nItemQty * (item.netPrice || 0);
        var fDisc = item.discountPct > 0 ? fGross * (item.discountPct / 100) : 0;
        fGrossSum += fGross;
        fDiscountSum += fDisc;
      });

      var fItemsGross = +(fGrossSum - fDiscountSum).toFixed(2);
      var fVat = Number(oAppState.getProperty("/pricing/backendVat") || 0);
      var fDelivery = Number(oAppState.getProperty("/pricing/backendDeliveryFee") || 0);
      var fTotal = +(fItemsGross + fVat + fDelivery).toFixed(2);

      oAppState.setProperty("/pricing/netValue", fItemsGross);
      oAppState.setProperty("/pricing/discounts", -fDiscountSum);
      oAppState.setProperty("/pricing/vat", fVat);
      oAppState.setProperty("/pricing/deliveryFee", fDelivery);
      oAppState.setProperty("/pricing/total", fTotal);
      oAppState.setProperty("/pricing/totalWithDelivery", fTotal);
    },

    onTargetQtyChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var oContext = oInput.getBindingContext("appState");
      var oItem = oContext && oContext.getObject();
      if (!oItem || oItem.isValueAdd || oItem.isSubItem) {
        oInput.setValue("1");
        return;
      }

      var sRaw = oEvent.getParameter("value");
      if (sRaw === undefined) {
        sRaw = oInput.getValue();
      }
      var sDigits = String(sRaw || "").replace(/\D/g, "").slice(0, 4);
      var nQty = parseInt(sDigits, 10);
      if (!nQty || nQty < 1) {
        nQty = 1;
      } else if (nQty > 9999) {
        nQty = 9999;
      }

      if (oInput.getValue() !== String(nQty)) {
        oInput.setValue(String(nQty));
      }

      oItem.qty = nQty;
      oItem.targetQty = nQty;

      var oAppState = this.getModel("appState");
      var aCart = oAppState.getProperty("/cart") || [];
      if (!oItem.isSubItem) {
        aCart.forEach(function (sub) {
          if ((sub.isSubItem || sub.isValueAdd) && sub.parentItem === oItem.item) {
            sub.qty = 1;
            sub.targetQty = 1;
          }
        });
      }
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
    },

    // ========================================================
    // PRICE OVERRIDE POPUP & ZCRM_ORIGINATIONS_SRV ODATA CALL
    // ========================================================
    _getOriginationsODataModel: function () {
      var oModel = this.getView().getModel("ZCRM_ORIGINATIONS_SRV") ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZCRM_ORIGINATIONS_SRV")) ||
                   this.getView().getModel("originationsOData") ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("originationsOData")) ||
                   sap.ui.getCore().getModel("ZCRM_ORIGINATIONS_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZCRM_ORIGINATIONS_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        this.getView().setModel(oModel, "ZCRM_ORIGINATIONS_SRV");
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZCRM_ORIGINATIONS_SRV");
        }
      }
      return oModel;
    },

    _getCustomerManageODataModel: function () {
      var oModel = (this.getView() && this.getView().getModel("ZCRM_CUSTOMER_MANAGE_SRV")) ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZCRM_CUSTOMER_MANAGE_SRV")) ||
                   sap.ui.getCore().getModel("ZCRM_CUSTOMER_MANAGE_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZCRM_CUSTOMER_MANAGE_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        if (this.getView()) {
          this.getView().setModel(oModel, "ZCRM_CUSTOMER_MANAGE_SRV");
        }
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZCRM_CUSTOMER_MANAGE_SRV");
        }
      }
      return oModel;
    },

    _getSalesOrderCreateODataModel: function () {
      var oModel = this.getView().getModel("ZSRA017_SALESORDER_CREATE_SRV") ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZSRA017_SALESORDER_CREATE_SRV")) ||
                   this.getView().getModel("salesOrderCreateOData") ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("salesOrderCreateOData")) ||
                   sap.ui.getCore().getModel("ZSRA017_SALESORDER_CREATE_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZSRA017_SALESORDER_CREATE_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        this.getView().setModel(oModel, "ZSRA017_SALESORDER_CREATE_SRV");
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZSRA017_SALESORDER_CREATE_SRV");
        }
      }
      return oModel;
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

    _getBaseDcODataModel: function () {
      var oModel = (this.getView() && this.getView().getModel("ZJDG_BASEDC_SRV")) ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZJDG_BASEDC_SRV")) ||
                   sap.ui.getCore().getModel("ZJDG_BASEDC_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZJDG_BASEDC_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        if (this.getView()) {
          this.getView().setModel(oModel, "ZJDG_BASEDC_SRV");
        }
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZJDG_BASEDC_SRV");
        }
      }
      return oModel;
    },

    _getOaaApiWrapperODataModel: function () {
      var oModel = (this.getView() && this.getView().getModel("ZOAA_API_WRAPPER_SRV")) ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZOAA_API_WRAPPER_SRV")) ||
                   sap.ui.getCore().getModel("ZOAA_API_WRAPPER_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZOAA_API_WRAPPER_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        if (this.getView()) {
          this.getView().setModel(oModel, "ZOAA_API_WRAPPER_SRV");
        }
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZOAA_API_WRAPPER_SRV");
        }
      }
      return oModel;
    },

    _getOaaUpdateWrapperODataModel: function () {
      var oModel = (this.getView() && this.getView().getModel("ZOAA_UPDATE_WRAPPER_SRV")) ||
                   (this.getOwnerComponent() && this.getOwnerComponent().getModel("ZOAA_UPDATE_WRAPPER_SRV")) ||
                   sap.ui.getCore().getModel("ZOAA_UPDATE_WRAPPER_SRV");

      if (!oModel || typeof oModel.read !== "function") {
        oModel = new sap.ui.model.odata.v2.ODataModel("/sap/opu/odata/sap/ZOAA_UPDATE_WRAPPER_SRV/", {
          useBatch: false,
          defaultBindingMode: "TwoWay"
        });
        if (this.getView()) {
          this.getView().setModel(oModel, "ZOAA_UPDATE_WRAPPER_SRV");
        }
        if (this.getOwnerComponent()) {
          this.getOwnerComponent().setModel(oModel, "ZOAA_UPDATE_WRAPPER_SRV");
        }
      }
      return oModel;
    },

    onPriceOveride: function (oEvent) {
      this.onOpenPriceOverrideDialog(oEvent);
    },

    onOpenPriceOverrideForSelected: function () {
      var oAppState = this.getModel("appState");
      var aCart = oAppState.getProperty("/cart") || [];
      if (!aCart || aCart.length === 0) {
        MessageToast.show(this.getText("addArticleFirstToast"));
        return;
      }
      var oFirstItem = aCart[0];
      this._priceOverrideItem = oFirstItem;
      this._priceOverrideContext = null;

      var oPriceOverrideModel = this.getView().getModel("priceOverrideModel");
      if (!oPriceOverrideModel) {
        oPriceOverrideModel = new JSONModel({});
        this.getView().setModel(oPriceOverrideModel, "priceOverrideModel");
      }
      var currentPrice = oFirstItem.netPrice !== undefined ? oFirstItem.netPrice : (oFirstItem.pricePerUnit || 0);
      var origPrice = oFirstItem.origNettPrice !== undefined ? oFirstItem.origNettPrice : currentPrice;
      oPriceOverrideModel.setData({
        itemNo: oFirstItem.item,
        articleNumber: oFirstItem.articleId || oFirstItem.artnumber || "",
        description: oFirstItem.name || oFirstItem.description || "",
        managerAuth: "",
        currentPrice: currentPrice,
        originalPrice: parseFloat(origPrice).toFixed(2),
        newPrice: ""
      });
      this._openPriceOverridePopup();
    },

    onOpenPriceOverrideDialog: function (oEvent) {
      var oSource = oEvent.getSource();
      var oContext = oSource.getBindingContext("appState");
      if (!oContext) return;
      var oItem = oContext.getObject();
      this._priceOverrideItem = oItem;
      this._priceOverrideContext = oContext;

      var oPriceOverrideModel = this.getView().getModel("priceOverrideModel");
      if (!oPriceOverrideModel) {
        oPriceOverrideModel = new JSONModel({});
        this.getView().setModel(oPriceOverrideModel, "priceOverrideModel");
      }

      var currentPrice = oItem.netPrice !== undefined ? oItem.netPrice : (oItem.pricePerUnit || 0);
      var origPrice = oItem.origNettPrice !== undefined ? oItem.origNettPrice : currentPrice;
      oPriceOverrideModel.setData({
        itemNo: oItem.item,
        articleNumber: oItem.articleId || oItem.artnumber || "",
        description: oItem.name || oItem.description || "",
        managerAuth: "",
        currentPrice: currentPrice,
        originalPrice: parseFloat(origPrice).toFixed(2),
        newPrice: ""
      });

      this._openPriceOverridePopup();
    },

    _openPriceOverridePopup: function () {
      var oView = this.getView();
      var that = this;

      var oExistingDialog = this.byId("priceOverrideDialog");
      if (oExistingDialog) {
        oExistingDialog.open();
        return;
      }

      if (!this._pPriceOverrideDialog) {
        this._pPriceOverrideDialog = Fragment.load({
          id: oView.getId(),
          name: "sap.ui.salesorder.store.view.fragments.PriceOverrideDialog",
          controller: this
        }).then(function (oDialog) {
          oView.addDependent(oDialog);
          return oDialog;
        }).catch(function (oErr) {
          that._pPriceOverrideDialog = null;
          console.error("Error loading PriceOverrideDialog:", oErr);
          MessageToast.show(that.getText("priceOverrideOpenErrorToast", [oErr.message || oErr]));
        });
      }

      if (this._pPriceOverrideDialog) {
        this._pPriceOverrideDialog.then(function (oDialog) {
          if (oDialog) {
            oDialog.open();
          }
        });
      }
    },

    onCancelPriceOverride: function () {
      var oExistingDialog = this.byId("priceOverrideDialog");
      if (oExistingDialog) {
        oExistingDialog.close();
      } else if (this._pPriceOverrideDialog) {
        this._pPriceOverrideDialog.then(function (oDialog) {
          if (oDialog) {
            oDialog.close();
          }
        });
      }
    },

    onConfirmPriceOverride: function () {
      var oPriceOverrideModel = this.getView().getModel("priceOverrideModel");
      if (!oPriceOverrideModel) return;

      var sManagerAuth = (oPriceOverrideModel.getProperty("/managerAuth") || "").trim();
      if (!sManagerAuth) {
        MessageBox.warning(this.getText("managerAuthRequiredWarning"));
        return;
      }

      var sNewPriceRaw = oPriceOverrideModel.getProperty("/newPrice");
      if (sNewPriceRaw === undefined || sNewPriceRaw === null || String(sNewPriceRaw).trim() === "") {
        MessageBox.warning(this.getText("enterNewSalesPriceWarning"));
        return;
      }

      var sCleanPrice = String(sNewPriceRaw).replace(/[^0-9.]+/g, "");
      var fNewPrice = parseFloat(sCleanPrice);
      if (isNaN(fNewPrice) || fNewPrice < 0) {
        MessageBox.warning(this.getText("enterValidNumericPriceWarning"));
        return;
      }

      var oItem = this._priceOverrideItem;
      if (!oItem && this._priceOverrideContext) {
        oItem = this._priceOverrideContext.getObject();
      }
      if (!oItem) {
        var oAppStateCheck = this.getModel("appState");
        var aCartCheck = (oAppStateCheck && oAppStateCheck.getProperty("/cart")) || [];
        if (aCartCheck.length > 0) {
          oItem = aCartCheck[0];
        }
      }

      if (!oItem) {
        MessageBox.warning(this.getText("noCartItemPriceOverrideWarning"));
        return;
      }

      var that = this;
      var oCustManageModel = this._getCustomerManageODataModel();
      var sKeyPath = "/PriceOverideSet(userId='" + encodeURIComponent(sManagerAuth) + "')";

      // Prepare filter criteria with Filter object as requested
      var aFilters = [
        new Filter("userId", FilterOperator.EQ, sManagerAuth)
      ];

      sap.ui.core.BusyIndicator.show(0);

      // Handler for PriceOverrideSet authorization result
      function applyPriceOverride(sAuthorized) {
        sap.ui.core.BusyIndicator.hide();

        switch (sAuthorized) {
          case "Y":
            var oAppState = that.getModel("appState");
            var aCart = oAppState.getProperty("/cart") || [];
            var nQty = Number(oItem.qty) || parseInt(oItem.qty, 10) || 1;
            var fOrigPrice = oItem.origNettPrice !== undefined ? parseFloat(oItem.origNettPrice) : (parseFloat(oItem.netPrice) || parseFloat(oItem.pricePerUnit) || 0);
            var fNewItemPrice = +fNewPrice.toFixed(2);
            var fNewUnitPrice = fNewItemPrice / nQty;

            // Check if discounted unit price is less than 75% of original unit price
            var discountPer = fOrigPrice > 0 ? (fNewUnitPrice / fOrigPrice) : 1;
            if (discountPer < 0.75) {
              var sWarnMess = that.getText("priceOverrideLowAmountWarning", [that.formatter.formatCurrency(fOrigPrice), that.formatter.formatCurrency(fNewUnitPrice)]);
              MessageBox.information(sWarnMess, {
                title: that.getText("priceOverrideNoticeTitle")
              });
            }

            // Update line item: entered price is Item Price; Unit Price = Item Price / Qty
            oItem.nettprice = fNewUnitPrice.toFixed(2);
            oItem.netPrice = fNewUnitPrice;
            oItem.unitprice = fNewUnitPrice;
            oItem.pricePerUnit = fNewUnitPrice;
            oItem.origNettPrice = fOrigPrice;
            oItem.itemPrice = fNewItemPrice;
            oItem.netValue = fNewItemPrice;
            oItem.overRideCond = "ZPRO";
            oItem.overRideEnabled = false;
            oItem.priceOverride = "Y";

            // Maintain ZPRO condition in order conditions table
            var aConditions = oAppState.getProperty("/conditions") || [];
            var sCondId = "cond-zpro-" + oItem.item;
            var sFormattedOverrideAmt = that.formatter.formatCurrency(fNewItemPrice);
            var bExistingCond = false;
            for (var c = 0; c < aConditions.length; c++) {
              if (aConditions[c].id === sCondId) {
                aConditions[c].amount = sFormattedOverrideAmt;
                aConditions[c].value = sFormattedOverrideAmt + " ZAR";
                bExistingCond = true;
                break;
              }
            }
            if (!bExistingCond) {
              aConditions.push({
                id: sCondId,
                conditionType: that.getText("priceOverrideCondLineFormat", [oItem.item]),
                amount: sFormattedOverrideAmt,
                per: that.getText("oneEaPer"),
                value: sFormattedOverrideAmt + " ZAR"
              });
            }
            oAppState.setProperty("/conditions", aConditions);

            oAppState.setProperty("/cart", aCart);
            that.recalculateTotals();

            that.onCancelPriceOverride();
            MessageToast.show(that.getText("priceOverriddenToast", [sFormattedOverrideAmt, oItem.item, sManagerAuth]));
            break;

          default:
            // Match Quote.controller.js message:
            MessageBox.alert(that.getText("priceOverrideNotAuthorizedAlert"));
            break;
        }
      }

      // Backend OData read call on PriceOverideSet (ZCRM_CUSTOMER_MANAGE_SRV)
      oCustManageModel.read(sKeyPath, {
        success: function (oData) {
          var sAuthed = "N";
          if (oData) {
            if (oData.authorized) {
              sAuthed = oData.authorized;
            } else if (oData.d && oData.d.authorized) {
              sAuthed = oData.d.authorized;
            } else if (oData.results && oData.results.length > 0) {
              sAuthed = oData.results[0].authorized;
            }
          }
          applyPriceOverride(sAuthed);
        },
        error: function (oErr) {
          sap.ui.core.BusyIndicator.hide();
          that._showBackendError(oErr, that.getText("priceOverrideAuthErrorTitle"));
        }
      });
    },

    onOpenAddCondition: function (oEvent) {
      var oContext = oEvent.getSource().getBindingContext("appState");
      var oItem = oContext.getObject();
      var that = this;
      var sApplyDiscountAction = this.getText("apply10DiscountBtn");

      MessageBox.confirm(this.getText("applyPromoDiscountConfirm", [oItem.name]), {
        title: this.getText("addPriceConditionTitle"),
        actions: [sApplyDiscountAction, MessageBox.Action.CANCEL],
        emphasizedAction: sApplyDiscountAction,
        onClose: function (sAction) {
          if (sAction === sApplyDiscountAction) {
            oItem.hasCondition = true;
            oItem.discountPct = 10;
            oItem.conditionText = that.getText("discount10Btn");
            that.recalculateTotals();
            MessageToast.show(that.getText("conditionDiscountAppliedToast", [oItem.item]));
          }
        }
      });
    },

    onRemoveCartItem: function (oEvent) {
      var oContext = oEvent.getSource().getBindingContext("appState");
      if (!oContext) {
        return;
      }
      var oItem = oContext.getObject();
      var oAppState = this.getModel("appState");
      var aCart = oAppState.getProperty("/cart") || [];
      var that = this;
      var sItemDesc = oItem.description || oItem.name || this.getText("itemLineFallbackName", [oItem.item]);

      MessageBox.confirm(this.getText("deleteLineItemConfirm", [oItem.item, sItemDesc]), {
        title: this.getText("deleteLineItemTitle"),
        actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
        emphasizedAction: MessageBox.Action.DELETE,
        onClose: function (sAction) {
          if (sAction === MessageBox.Action.DELETE) {
            var bHadTvLic = aCart.some(function (it) {
              return String(it.tvLicReq || "").toUpperCase() === "Y";
            });

            var aFiltered = aCart.filter(function (it) {
              return it.item !== oItem.item && it.parentItem !== oItem.item && it.mainArtnr !== oItem.articleId;
            });

            // Auto-clean TV license line item and clear TV License Type dropdown if no remaining articles require it
            var bNeedsTvLic = aFiltered.some(function (it) {
              return String(it.tvLicReq || "").toUpperCase() === "Y";
            });
            if (!bNeedsTvLic) {
              aFiltered = aFiltered.filter(function (it) {
                return it.tvlic !== "Y";
              });
              if (bHadTvLic) {
                oAppState.setProperty("/orderHeader/tvLicenseType", "");
                oAppState.setProperty("/orderHeader/tvLicenseTypeText", "");
                oAppState.setProperty("/review/shippingDetails/tvLicenseType", "");
                var oSelectTvLicense = that.byId("selTvLicenseTypeDropdown");
                if (oSelectTvLicense) {
                  oSelectTvLicense.setSelectedKey("");
                  oSelectTvLicense.setSelectedItem(null);
                  oSelectTvLicense.setValueState("None");
                }
                var oSelectReviewTvLicense = that.byId("selReviewTvLicenseType");
                if (oSelectReviewTvLicense) {
                  oSelectReviewTvLicense.setSelectedKey("");
                  oSelectReviewTvLicense.setSelectedItem(null);
                }
              }
            }

            that._renumberCartItems(aFiltered);
            oAppState.setProperty("/cart", aFiltered);
            oAppState.setProperty("/cartCount", aFiltered.length);
            var aCurrentNotices = oAppState.getProperty("/deliveryValidationNotices") || [];
            oAppState.setProperty("/deliveryValidationNotices", aCurrentNotices.filter(function (n) {
              return n.itemKey !== oItem.item;
            }));
            that.recalculateTotals();
            that.updateCartSourcingEvaluation();
            that._syncTvLicenseState();
            that._applyWizardNextButtonText("stepProducts");
            MessageToast.show(that.getText("lineItemDeletedToast", [oItem.item]));
          }
        }
      });
    },

    _isValidSalesPersonId: function (sVal) {
      return this._validateSalesPersonIdValue(sVal) === "";
    },

    _updateProductsStepValidation: function () {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return false;
      }
      var aCart = oAppState.getProperty("/cart") || [];
      var that = this;
      var bProductsValid = aCart.length > 0 && aCart.every(function (oItem) {
        return oItem && that._isValidSalesPersonId(oItem.salesPersonId);
      });
      oAppState.setProperty("/productsStepValid", bProductsValid);

      var oWizard = this.byId("salesOrderWizard");
      var oStepProducts = this.byId("stepProducts");
      if (oStepProducts) {
        oStepProducts.setValidated(bProductsValid);
        if (oWizard) {
          if (bProductsValid) {
            oWizard.validateStep(oStepProducts);
          } else {
            oWizard.invalidateStep(oStepProducts);
          }
        }
      }
      return bProductsValid;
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
      var oContext = oInput.getBindingContext("appState");
      if (!oContext) {
        return;
      }
      var oModel = oContext.getModel();
      var sPath = oContext.getPath();
      oModel.setProperty(sPath + "/salesPersonId", sDigits);
      oModel.setProperty(sPath + "/salesPerson", sDigits);

      if (!sDigits) {
        if (!bSkipEmptyError) {
          oModel.setProperty(sPath + "/salesPersonIdError", this.getText("salesPersonIdRequiredError"));
        }
        this._updateProductsStepValidation();
        return;
      }

      if (!this._bSalesPersonsLoaded && !this._bSalesPersonsLoadError) {
        var that = this;
        this._loadSalesPersonSet().then(function () {
          var sCurrent = String(oModel.getProperty(sPath + "/salesPersonId") || "").trim();
          var sAsyncErr = that._validateSalesPersonIdValue(sCurrent);
          oModel.setProperty(sPath + "/salesPersonIdError", sAsyncErr);
          that._showSalesPersonNotFoundToast(sPath, sCurrent, sAsyncErr);
          that._updateProductsStepValidation();
        });
        return;
      }

      var sSyncErr = this._validateSalesPersonIdValue(sDigits);
      oModel.setProperty(sPath + "/salesPersonIdError", sSyncErr);
      this._showSalesPersonNotFoundToast(sPath, sDigits, sSyncErr);
      this._updateProductsStepValidation();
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
      var oContext = oInput.getBindingContext("appState");
      if (oContext) {
        var oModel = oContext.getModel();
        var sPath = oContext.getPath();
        oModel.setProperty(sPath + "/salesPersonId", sDigits);
        oModel.setProperty(sPath + "/salesPerson", sDigits);
        oModel.setProperty(
          sPath + "/salesPersonIdError",
          sDigits ? "" : this.getText("salesPersonIdRequiredError")
        );
      }
      this._updateProductsStepValidation();
    },

    onSalesPersonIdChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var sRaw = oEvent.getParameter("value");
      if (sRaw === undefined) {
        sRaw = oInput.getValue();
      }
      this._validateSalesPersonInputControl(oInput, sRaw, false);
    },

    onItemCategoryChange: function (oEvent) {
      var oContext = oEvent.getSource().getBindingContext("appState");
      if (!oContext) {
        return;
      }
      var oItem = oContext.getObject();
      var oSelectedItem = oEvent.getParameter("selectedItem");
      var sKey = oSelectedItem ? oSelectedItem.getKey() : oEvent.getSource().getSelectedKey();
      oItem.itemCat = sKey || "";
      oItem.itemCatagory = sKey || "";
      this.updateCartSourcingEvaluation();
    },

    onRejectionReasonChange: function (oEvent) {
      var oContext = oEvent.getSource().getBindingContext("appState");
      if (!oContext) {
        return;
      }
      var oItem = oContext.getObject();
      var oSelectedItem = oEvent.getParameter("selectedItem");
      var sKey = oSelectedItem ? oSelectedItem.getKey() : "";
      var sText = oSelectedItem ? oSelectedItem.getText() : "";
      if (sKey && sKey !== "-") {
        MessageToast.show(this.getText("rejectionReasonSetToast", [sText, oItem.item]));
      } else {
        MessageToast.show(this.getText("rejectionReasonClearedToast", [oItem.item]));
      }
    },

    onCartTabSelect: function (oEvent) {
      var sKey = oEvent.getParameter("key") || oEvent.getSource().getSelectedKey();
      this.getModel("appState").setProperty("/cartTab", sKey);
    },

    onAddConditionRow: function () {
      var oAppState = this.getModel("appState");
      var aConditions = oAppState.getProperty("/conditions") || [];
      aConditions.push({
        id: "cond-" + Date.now(),
        conditionType: "",
        amount: "",
        per: this.getText("oneEaPer"),
        value: ""
      });
      oAppState.setProperty("/conditions", aConditions);
      MessageToast.show(this.getText("conditionRowAddedToast"));
    },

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

    // ========================================================
    // VALUE-ADD POPUP & ADD-ON SELECTION
    // ========================================================
    onOpenValueAddPopup: function (oEvent) {
      var oContext = oEvent.getSource().getBindingContext("appState");
      this._selectedParentCartItem = oContext ? oContext.getObject() : null;
      var sMainArticle = (this._selectedParentCartItem && (this._selectedParentCartItem.articleId || this._selectedParentCartItem.artnumber)) || "ART-CND-01";

      var aAddonProducts = [];
      var oAddons = sap.ui.getCore().getModel("oAddons") || this.getModel("oAddons");
      if (oAddons) {
        var aCached = oAddons.getProperty("/" + sMainArticle);
        if (Array.isArray(aCached) && aCached.length > 0) {
          aAddonProducts = aCached.map(function (it) {
            return {
              mainArticle: sMainArticle,
              addonArticle: it.artNr,
              description: it.desc,
              price: it.price
            };
          });
        }
      }

      if (aAddonProducts.length === 0 && this._selectedParentCartItem && this._selectedParentCartItem.addons) {
        try {
          var aRaw = typeof this._selectedParentCartItem.addons === "string" ? JSON.parse(this._selectedParentCartItem.addons) : this._selectedParentCartItem.addons;
          if (Array.isArray(aRaw) && aRaw.length > 0) {
            aAddonProducts = aRaw.map(function (it) {
              return {
                mainArticle: sMainArticle,
                addonArticle: it.artNr || it.addonArticle,
                description: it.desc || it.description,
                price: it.price
              };
            });
          }
        } catch (e) {
          console.warn("Could not parse parent addons", e);
        }
      }

      if (aAddonProducts.length === 0) {
        aAddonProducts = [
          { mainArticle: sMainArticle, addonArticle: "ZEGP-24", description: this.getText("addonExtendedWarrantyDesc"), price: "599.00" },
          { mainArticle: sMainArticle, addonArticle: "ACC-PROT-01", description: this.getText("addonSurgeProtectorDesc"), price: "299.00" },
          { mainArticle: sMainArticle, addonArticle: "ACC-SRV-DEL", description: this.getText("addonWhiteGloveDeliveryDesc"), price: "450.00" }
        ];
      }

      var oValueAddModel = this.getView().getModel("valueAddModel");
      if (!oValueAddModel) {
        oValueAddModel = new JSONModel({ items: aAddonProducts, allItems: aAddonProducts });
        this.getView().setModel(oValueAddModel, "valueAddModel");
      } else {
        oValueAddModel.setProperty("/items", aAddonProducts);
        oValueAddModel.setProperty("/allItems", aAddonProducts);
      }

      var oView = this.getView();
      var that = this;

      if (!this._pValueAddDialog) {
        this._pValueAddDialog = Fragment.load({
          id: oView.getId(),
          name: "sap.ui.salesorder.store.view.fragments.ValueAddDialog",
          controller: this
        }).then(function (oDialog) {
          oView.addDependent(oDialog);
          return oDialog;
        });
      }

      this._pValueAddDialog.then(function (oDialog) {
        var oTable = Fragment.byId(oView.getId(), "valueAddTable");
        if (oTable) {
          oTable.removeSelections(true);
        }
        var oSearchField = Fragment.byId(oView.getId(), "valueAddSearchField");
        if (oSearchField) {
          oSearchField.setValue("");
        }
        oDialog.open();
      });
    },

    onLiveSearchValueAdd: function (oEvent) {
      var sValue = (oEvent.getParameter("newValue") || "").toLowerCase().trim();
      var oModel = this.getView().getModel("valueAddModel");
      var aAll = oModel.getProperty("/allItems") || [];
      if (!sValue) {
        oModel.setProperty("/items", aAll);
      } else {
        var aFiltered = aAll.filter(function (it) {
          return it.addonArticle.toLowerCase().indexOf(sValue) !== -1 ||
                 it.description.toLowerCase().indexOf(sValue) !== -1 ||
                 it.mainArticle.toLowerCase().indexOf(sValue) !== -1;
        });
        oModel.setProperty("/items", aFiltered);
      }
    },

    onConfirmValueAddSelection: function () {
      var oView = this.getView();
      var oTable = Fragment.byId(oView.getId(), "valueAddTable");
      var aSelected = oTable ? oTable.getSelectedItems() : [];

      if (!aSelected || aSelected.length === 0) {
        MessageToast.show(this.getText("selectOneAddonToast"));
        return;
      }

      var oAppState = this.getModel("appState");
      var aCart = oAppState.getProperty("/cart") || [];
      var oParent = this._selectedParentCartItem;
      var sParentItem = oParent ? oParent.item : "10";
      var sMainArticle = oParent ? (oParent.articleId || oParent.artnumber) : "";
      var nParentQty = (oParent && oParent.qty) ? oParent.qty : 1;
      var sOrderType = oAppState.getProperty("/orderHeader/orderType") || "ZOR";

      // Find parent index in cart
      var nParentIndex = -1;
      for (var i = 0; i < aCart.length; i++) {
        if (aCart[i].item === sParentItem) {
          nParentIndex = i;
          break;
        }
      }

      var aNewItems = [];
      for (var j = 0; j < aSelected.length; j++) {
        var oAddon = aSelected[j].getBindingContext("valueAddModel").getObject();
        var fPrice = parseFloat(oAddon.price) || 0;
        var fTotal = +fPrice.toFixed(2);
        var sSite = (oParent && oParent.site) || this._getResolvedSite(oAddon.addonArticle);

        var oNewItem = {
          item: "",
          articleId: oAddon.addonArticle,
          artnumber: sMainArticle,
          addOnArt: oAddon.addonArticle,
          mainArtnr: sMainArticle,
          mainArtPrice: oParent ? oParent.netPrice : 0,
          targetQty: 1,
          qty: 1,
          qtyEnabled: false,
          um: "EA",
          description: oAddon.description,
          name: oAddon.description,
          addOnArtDescription: oAddon.description,
          productNo: "PRD-" + oAddon.addonArticle,
          valueAdds: "-",
          pricePerUnit: fPrice,
          netPrice: fPrice,
          unitprice: fPrice,
          origNettPrice: fPrice,
          itemPrice: fTotal,
          netValue: fTotal,
          salesPersonId: (oParent && oParent.salesPersonId) || "",
          salesPerson: (oParent && oParent.salesPersonId) || "",
          site: sSite,
          delsite: (oParent && oParent.delsite) || sSite,
          itemCat: "",
          itemCatagory: "",
          itemCategories: [],
          extendedGuarantee: oAddon.addonArticle.indexOf("EGP") !== -1 || oAddon.addonArticle.indexOf("1001") !== -1 ? oAddon.addonArticle : "-",
          rejReason: "",
          rejReasons: [],
          discountPct: 0,
          hasCondition: false,
          conditionText: "",
          overRideCond: "",
          overRideEnabled: false,
          priceOverride: "",
          tvLicReq: "N",
          serialized: "N",
          serNoReq: "N",
          addOnEnabled: false,
          linkMainArt: true,
          egp: "Y",
          tvlic: "N",
          isSubItem: true,
          isValueAdd: true,
          sourcing: "N",
          sourcingCode: "NO_SOURCING",
          parentItem: sParentItem
        };
        aNewItems.push(oNewItem);
      }

      // Insert directly after parent/existing sub-items and renumber all items sequentially (10, 20, 30...)
      if (nParentIndex !== -1) {
        var nInsertAt = nParentIndex + 1;
        while (nInsertAt < aCart.length && aCart[nInsertAt].parentItem === sParentItem) {
          nInsertAt++;
        }
        for (var k = 0; k < aNewItems.length; k++) {
          aCart.splice(nInsertAt + k, 0, aNewItems[k]);
        }
      } else {
        aNewItems.forEach(function (it) { aCart.push(it); });
      }

      this._renumberCartItems(aCart);
      oAppState.setProperty("/cart", aCart);
      oAppState.setProperty("/cartCount", aCart.length);

      for (var m = 0; m < aNewItems.length; m++) {
        this._loadItemCategoriesForCartItem(aNewItems[m], aNewItems[m].articleId, aNewItems[m].site, sOrderType, true);
      }

      this.recalculateTotals();
      this._updateProductsStepValidation();

      if (this._pValueAddDialog) {
        this._pValueAddDialog.then(function (oDialog) {
          oDialog.close();
        });
      }

      MessageToast.show(this.getText("addonsAddedToCartToast", [aNewItems.length]));
    },

    onCloseValueAddDialog: function () {
      if (this._pValueAddDialog) {
        this._pValueAddDialog.then(function (oDialog) {
          oDialog.close();
        });
      }
    },

    // ========================================================
    // STEP 5: DELIVERY METHOD & SOURCING STRATEGY (SRS V3.3)
    // ========================================================
    onSelectDeliveryCND: function (oMethod) {
      var oAppState = this.getModel("appState");
      var bFromCard = oMethod && typeof oMethod === "object" && oMethod.methodKey === "CND";
      var sTitle = (bFromCard && oMethod.title) ? oMethod.title : this.getText("deliveryMethodCND");
      var sSubtitle = (bFromCard && oMethod.subtitle !== undefined) ? oMethod.subtitle : this.getText("deliveryMethodCNDSubtitle");
      oAppState.setProperty("/deliveryValidationPassed", false);
      oAppState.setProperty("/delivery/methodKey", "CND");
      oAppState.setProperty("/delivery/vsbed", (bFromCard && oMethod.vsbed) ? oMethod.vsbed : "01");
      oAppState.setProperty("/delivery/cndExpanded", true);
      oAppState.setProperty("/delivery/cncExpanded", false);
      oAppState.setProperty("/delivery/cnpExpanded", false);
      oAppState.setProperty("/delivery/methodTitle", sTitle);
      oAppState.setProperty("/delivery/methodSubtitle", sSubtitle);
      oAppState.setProperty("/delivery/deliveryType", this.getText("deliveryTypeDelivery"));
      oAppState.setProperty("/review/shippingDetails/deliveryMethod", sTitle);
      var oDelAddr = oAppState.getProperty("/delivery/deliveryAddress");
      var sAddrStatus = String((oDelAddr && oDelAddr.status) || "").toUpperCase();
      var bUpdated = oAppState.getProperty("/delivery/deliveryAddressUpdated") === true;
      oAppState.setProperty("/delivery/deliveryAddressUpdatePending", !bUpdated && (sAddrStatus === "MODIFIED" || sAddrStatus === "NEW"));
      var aShipToOpts = oAppState.getProperty("/delivery/shipToOptions") || [];
      if (aShipToOpts.length === 0) {
        this._loadShipToSetByFunction("SH");
      }
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      MessageToast.show(this.getText("deliveryMethodSelectedToast", [sTitle]));
    },

    onOpenDeliveryAddressValidation: function () {
      var that = this;
      var oAppState = this.getModel("appState");
      var oDelAddr = oAppState.getProperty("/delivery/deliveryAddress") || {};
      var oShipToAddr = oAppState.getProperty("/delivery/shipToAddress") || {};
      var oCust = oAppState.getProperty("/customer") || {};
      var sSelectedShipTo = String(oAppState.getProperty("/delivery/shipTo") || "").trim();
      var oPrefillAddr = (oDelAddr && (oDelAddr.street || oDelAddr.streetName || oDelAddr.city || oDelAddr.postalCode))
        ? oDelAddr
        : ((oShipToAddr && (oShipToAddr.street || oShipToAddr.city || oShipToAddr.postalCode))
            ? {
                street: oShipToAddr.street || "",
                streetNumber: oShipToAddr.streetNumber || "",
                streetName: oShipToAddr.streetName || oShipToAddr.street || "",
                suburb: oShipToAddr.suburb || "",
                city: oShipToAddr.city || "",
                province: oShipToAddr.state || oShipToAddr.province || oShipToAddr.region || "",
                region: oShipToAddr.state || oShipToAddr.province || oShipToAddr.region || "",
                postalCode: oShipToAddr.postalCode || "",
                country: oShipToAddr.country || "ZA",
                latitude: oShipToAddr.latitude || "",
                longitude: oShipToAddr.longitude || ""
              }
            : null);
      var oParams = {
        isNewCustomer: false,
        partner: oCust.bpNumber || sSelectedShipTo || null,
        deliveryPartner: sSelectedShipTo || oAppState.getProperty("/delivery/deliveryPartner") || null,
        address: oPrefillAddr
      };

      this.openAddressValidationDialog("Delivery Address", function (oSelectedAddress, response) {
        if (oSelectedAddress) {
          var sFormatted = oSelectedAddress.formatted || (oSelectedAddress.street + ", " + oSelectedAddress.city + ", " + (oSelectedAddress.region || "") + " " + (oSelectedAddress.postalCode || ""));
          
          var oAddrObj = {
            street: oSelectedAddress.street || "",
            streetNumber: oSelectedAddress.streetNumber || "",
            streetName: oSelectedAddress.streetName || "",
            suburb: oSelectedAddress.suburb || "",
            city: oSelectedAddress.city || "",
            postalCode: oSelectedAddress.postalCode || "",
            region: oSelectedAddress.region || oSelectedAddress.province || "",
            province: oSelectedAddress.province || oSelectedAddress.region || "",
            country: oSelectedAddress.country || that.getText("defaultCountrySouthAfrica"),
            formatted: sFormatted,
            status: oSelectedAddress.status || "VALIDATED",
            statusState: that.formatter && that.formatter.addressStatusState ? that.formatter.addressStatusState(oSelectedAddress.status || "VALIDATED") : "Success",
            dwellingType: oSelectedAddress.dwellingType || "HOUSE",
            latitude: oSelectedAddress.latitude || "",
            longitude: oSelectedAddress.longitude || "",
            deliveryPartner: oSelectedAddress.deliveryPartner || null,
            score: oSelectedAddress.score || null,
            scoreString: oSelectedAddress.scoreString || "",
            order: oSelectedAddress.order || null,
            validated: true
          };

          oAppState.setProperty("/delivery/deliveryAddress", oAddrObj);
          oAppState.setProperty("/delivery/address", oAddrObj);
          oAppState.setProperty("/delivery/deliveryAddressCapturedViaDialog", true);
          if (oSelectedAddress.deliveryPartner) {
            oAppState.setProperty("/delivery/deliveryPartner", oSelectedAddress.deliveryPartner);
          }
          if (oSelectedAddress.order) {
            if (oSelectedAddress.order.deliveryInstruction) {
              oAppState.setProperty("/delivery/deliveryInstruction", oSelectedAddress.order.deliveryInstruction);
              oAppState.setProperty("/review/shippingDetails/deliveryInstruction", oSelectedAddress.order.deliveryInstruction);
            }
            if (typeof oSelectedAddress.order.weekendDelivery === "boolean") {
              oAppState.setProperty("/delivery/weekendDelivery", oSelectedAddress.order.weekendDelivery);
            }
          }
          oAppState.setProperty("/deliveryCaptureResponse", response);
          
          // Also sync to shipToAddress for downstream review steps
          oAppState.setProperty("/delivery/shipToAddress/street", oSelectedAddress.street || "");
          oAppState.setProperty("/delivery/shipToAddress/city", oSelectedAddress.city || "");
          oAppState.setProperty("/delivery/shipToAddress/postalCode", oSelectedAddress.postalCode || "");
          oAppState.setProperty("/delivery/shipToAddress/state", oSelectedAddress.region || oSelectedAddress.province || "");
          oAppState.setProperty("/delivery/shipToAddress/country", oSelectedAddress.country || that.getText("defaultCountrySouthAfrica"));
          oAppState.setProperty("/delivery/shipToAddress/formatted", sFormatted);
          oAppState.setProperty("/delivery/shipToAddress/latitude", oAddrObj.latitude || "");
          oAppState.setProperty("/delivery/shipToAddress/longitude", oAddrObj.longitude || "");
          oAppState.setProperty("/review/shippingDetails/address", sFormatted);

          if (!oAddrObj.latitude || !oAddrObj.longitude) {
            that._resolveDeliveryAddressCoordinates(oAddrObj);
          }

          that.updateCartSourcingEvaluation();
          that._updatePendingActionText();

          var sMethodKey = String(oAppState.getProperty("/delivery/methodKey") || "CND").toUpperCase();
          var sAddrStatus = String(oAddrObj.status || "").toUpperCase();
          if (sMethodKey === "CND" && (sAddrStatus === "MODIFIED" || sAddrStatus === "NEW")) {
            oAppState.setProperty("/delivery/deliveryAddressUpdatePending", true);
            oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
            oAppState.setProperty("/delivery/deliveryAddressUpdated", false);
            oAppState.setProperty("/delivery/shipToLocked", false);
            oAppState.setProperty("/delivery/deliveryAddressCustomerTitle", "");
            oAppState.setProperty("/delivery/deliveryAddressCustomerName", "");
            oAppState.setProperty("/delivery/addressCreatedCustomerNo", "");
            oAppState.setProperty("/delivery/userSelectedShipTo", false);
            oAppState.setProperty("/deliveryValidationPassed", false);
            that._clearAddressNameTitleValueStates("selectUpdateDelAddrTitle", "inputUpdateDelAddrName");
            var oStep5Pending = that.byId("stepDeliveryMethod");
            var oWizardPending = that.byId("salesOrderWizard");
            if (oStep5Pending) {
              oStep5Pending.setValidated(false);
              if (oWizardPending) {
                oWizardPending.discardProgress(oStep5Pending);
                oWizardPending.invalidateStep(oStep5Pending);
              }
            }
            MessageToast.show(
              that.getText(sAddrStatus === "NEW" ? "newDeliveryAddrCaptureToast" : "modifiedDeliveryAddrCaptureToast")
            );
          } else {
            oAppState.setProperty("/delivery/deliveryAddressUpdatePending", false);
            oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
            oAppState.setProperty("/delivery/deliveryAddressUpdated", false);
            oAppState.setProperty("/delivery/shipToLocked", false);
            oAppState.setProperty("/delivery/deliveryAddressCustomerTitle", "");
            oAppState.setProperty("/delivery/deliveryAddressCustomerName", "");
            oAppState.setProperty("/delivery/addressCreatedCustomerNo", "");
            oAppState.setProperty("/delivery/userSelectedShipTo", false);
            that._clearAddressNameTitleValueStates("selectUpdateDelAddrTitle", "inputUpdateDelAddrName");
            MessageToast.show(that.getText("deliveryAddressValidatedToast", [sFormatted]));
          }
        }
      }, oParams);
    },

    _updateDeliveryAddressInBackend: function (oAddrObj) {
      var oAppState = this.getModel("appState");
      if (!oAppState || !oAddrObj) {
        return;
      }

      var sDelCustTitle = String(oAppState.getProperty("/delivery/deliveryAddressCustomerTitle") || "").trim();
      var sDelCustName = String(oAppState.getProperty("/delivery/deliveryAddressCustomerName") || "").trim();
      if (!this._validateAddressNameTitleFields("selectUpdateDelAddrTitle", "inputUpdateDelAddrName", sDelCustTitle, sDelCustName, false)) {
        return;
      }

      var oSalesOrderManageModel = this._getSalesOrderManageODataModel();
      if (!oSalesOrderManageModel) {
        var sMissingModelMsg = this.getText("salesOrderManageModelMissing");
        oAppState.setProperty("/delivery/deliveryAddressUpdatePending", true);
        oAppState.setProperty("/delivery/deliveryAddressUpdateError", sMissingModelMsg);
        MessageBox.error(sMissingModelMsg);
        return;
      }

      var oCustomer = oAppState.getProperty("/customer") || {};
      var sKunnr = String(
        oCustomer.selectedBpNumber ||
        oCustomer.bpNumber ||
        oCustomer.BpId ||
        oCustomer.coBpId ||
        ""
      ).trim();
      if (!sKunnr) {
        var sShipToBp = String(oAppState.getProperty("/delivery/shipTo") || "").trim();
        if (sShipToBp && !/^0{3,}\d+$/.test(sShipToBp)) {
          sKunnr = sShipToBp;
        }
      }
      if (!sKunnr) {
        var sSoldTo = String(oAppState.getProperty("/orderHeader/soldToParty") || "").trim();
        if (sSoldTo) {
          sKunnr = sSoldTo.split(" - ")[0].trim();
        }
      }

      var sCountryRaw = String(oAddrObj.country || oCustomer.country || "ZA").trim();
      var sCountry = (sCountryRaw.toUpperCase() === "SOUTH AFRICA" || sCountryRaw.toUpperCase() === String(this.getText("defaultCountrySouthAfrica") || "").toUpperCase()) ? "ZA" : sCountryRaw.slice(0, 3);
      var sStreet = String(
        oAddrObj.street ||
        [oAddrObj.streetNumber, oAddrObj.streetName].filter(Boolean).join(" ") ||
        ""
      ).trim();
      var sPhone = String(
        oCustomer.telephone ||
        oCustomer.cellno ||
        oAppState.getProperty("/delivery/shipToAddress/phone") ||
        ""
      ).trim();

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

      var sAddrStatusForMsg = String(oAddrObj.status || "").toUpperCase();
      var bIsNewAddr = sAddrStatusForMsg === "NEW";
      var that = this;
      oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
      sap.ui.core.BusyIndicator.show(0);

      oSalesOrderManageModel.create("/update_del_addSet", oUpdateDelAddPayload, {
        success: function (oData) {
          sap.ui.core.BusyIndicator.hide();
          var sFallbackErr = that.getText(bIsNewAddr ? "addNewDeliveryAddressFailed" : "updateDeliveryAddressFailed");
          var sBackendErr = that._extractBackendEntityError(oData, sFallbackErr);
          if (sBackendErr) {
            oAppState.setProperty("/delivery/deliveryAddressUpdatePending", true);
            oAppState.setProperty("/delivery/deliveryAddressUpdateError", sBackendErr);
            oAppState.setProperty("/deliveryValidationPassed", false);
            var oStep5Err = that.byId("stepDeliveryMethod");
            var oWizardErr = that.byId("salesOrderWizard");
            if (oStep5Err) {
              oStep5Err.setValidated(false);
              if (oWizardErr) {
                oWizardErr.invalidateStep(oStep5Err);
              }
            }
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

          oAppState.setProperty("/delivery/deliveryAddressUpdatePending", false);
          oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
          oAppState.setProperty("/delivery/deliveryAddressUpdated", true);
          oAppState.setProperty("/delivery/deliveryAddressCapturedViaDialog", true);
          oAppState.setProperty("/delivery/shipToLocked", true);
          oAppState.setProperty("/delivery/address", oAddrObj);
          oAppState.setProperty("/delivery/addressCreatedCustomerNo", sCreatedDelCustomerNo);
          if (sCreatedDelCustomerNo) {
            var sShipToDispName = sDelCustName || String(oCustomer.name || oCustomer.CustomerName || "").trim();
            if (!oCustomer.selectedBpNumber) {
              oCustomer.selectedBpNumber = String(oCustomer.bpNumber || oCustomer.BpId || "").trim();
            }
            if (!oCustomer.selectedCustomerName) {
              oCustomer.selectedCustomerName = String(oCustomer.name || oCustomer.CustomerName || "").trim();
            }
            oAppState.setProperty("/customer", oCustomer);
            oAppState.setProperty("/delivery/shipTo", sCreatedDelCustomerNo);
            oAppState.setProperty(
              "/delivery/shipToName",
              sShipToDispName ? (sCreatedDelCustomerNo + " - " + sShipToDispName) : sCreatedDelCustomerNo
            );
            oAppState.setProperty("/delivery/userSelectedShipTo", false);
            oAppState.setProperty(
              "/orderHeader/shipToParty",
              sShipToDispName ? (sCreatedDelCustomerNo + " - " + sShipToDispName) : sCreatedDelCustomerNo
            );
          }
          if (!oAppState.getProperty("/orderHeader/orderType")) {
            that._applyDefaultCustomerPayee();
          }
          that._loadPartnerDropdowns();
          MessageToast.show(that.getText(bIsNewAddr ? "newDeliveryAddressAddedToast" : "deliveryAddressUpdatedToast"));
          that.updateCartSourcingEvaluation();
          that.onDeliveryContinuePress();
        },
        error: function (oError) {
          sap.ui.core.BusyIndicator.hide();
          var sFallbackErr = that.getText(bIsNewAddr ? "addNewDeliveryAddressRetryError" : "updateDeliveryAddressRetryError");
          var sErrMsg = that._extractODataErrorMessage(oError, sFallbackErr);
          oAppState.setProperty("/delivery/deliveryAddressUpdatePending", true);
          oAppState.setProperty("/delivery/deliveryAddressUpdateError", sErrMsg);
          oAppState.setProperty("/deliveryValidationPassed", false);
          var oStep5Err = that.byId("stepDeliveryMethod");
          var oWizardErr = that.byId("salesOrderWizard");
          if (oStep5Err) {
            oStep5Err.setValidated(false);
            if (oWizardErr) {
              oWizardErr.invalidateStep(oStep5Err);
            }
          }
          MessageBox.error(sErrMsg, {
            title: that.getText(bIsNewAddr ? "addNewDeliveryAddressErrorTitle" : "deliveryAddressUpdateErrorTitle")
          });
        }
      });
    },

    onUpdateDeliveryAddress: function () {
      var oAppState = this.getModel("appState");
      var oAddrObj = oAppState && oAppState.getProperty("/delivery/deliveryAddress");
      if (!oAddrObj) {
        MessageBox.warning(this.getText("validateDeliveryAddressFirstWarning"));
        return;
      }
      var sDelCustTitle = String(oAppState.getProperty("/delivery/deliveryAddressCustomerTitle") || "").trim();
      var sDelCustName = String(oAppState.getProperty("/delivery/deliveryAddressCustomerName") || "").trim();
      if (!this._validateAddressNameTitleFields("selectUpdateDelAddrTitle", "inputUpdateDelAddrName", sDelCustTitle, sDelCustName, false)) {
        return;
      }
      this._updateDeliveryAddressInBackend(oAddrObj);
    },

    onRetryUpdateDeliveryAddress: function () {
      this.onUpdateDeliveryAddress();
    },

    onSelectClickAndCollectCNC: function (oMethod) {
      var oAppState = this.getModel("appState");
      var bFromCard = oMethod && typeof oMethod === "object" && oMethod.methodKey === "CNC";
      var sTitle = (bFromCard && oMethod.title) ? oMethod.title : this.getText("deliveryMethodCNC");
      var sSubtitle = (bFromCard && oMethod.subtitle !== undefined) ? oMethod.subtitle : this.getText("deliveryMethodCNCSubtitle");
      oAppState.setProperty("/deliveryValidationPassed", false);
      oAppState.setProperty("/delivery/deliveryAddressUpdatePending", false);
      oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
      oAppState.setProperty("/delivery/methodKey", "CNC");
      oAppState.setProperty("/delivery/vsbed", (bFromCard && oMethod.vsbed) ? oMethod.vsbed : "02");
      oAppState.setProperty("/delivery/cndExpanded", false);
      oAppState.setProperty("/delivery/cncExpanded", true);
      oAppState.setProperty("/delivery/cnpExpanded", false);
      oAppState.setProperty("/delivery/methodTitle", sTitle);
      oAppState.setProperty("/delivery/methodSubtitle", sSubtitle);
      oAppState.setProperty("/delivery/deliveryType", this.getText("deliveryTypePick"));
      oAppState.setProperty("/review/shippingDetails/deliveryMethod", sTitle);
      var oStore = oAppState.getProperty("/delivery/collectionStore");
      if (oStore && oStore.storeName) {
        oAppState.setProperty("/review/shippingDetails/shipTo", oStore.storeName);
        oAppState.setProperty("/review/shippingDetails/address", oStore.address);
      }
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      MessageToast.show(this.getText("deliveryMethodSelectedToast", [sTitle]));
    },

    onSelectBopisCNP: function (oMethod) {
      var oAppState = this.getModel("appState");
      var bFromCard = oMethod && typeof oMethod === "object" && oMethod.methodKey === "CNP";
      var sTitle = (bFromCard && oMethod.title) ? oMethod.title : this.getText("deliveryMethodCNP");
      var sSubtitle = (bFromCard && oMethod.subtitle !== undefined) ? oMethod.subtitle : this.getText("deliveryMethodCNPSubtitle");
      oAppState.setProperty("/deliveryValidationPassed", false);
      oAppState.setProperty("/delivery/deliveryAddressUpdatePending", false);
      oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
      oAppState.setProperty("/delivery/methodKey", "CNP");
      oAppState.setProperty("/delivery/vsbed", (bFromCard && oMethod.vsbed) ? oMethod.vsbed : "03");
      oAppState.setProperty("/delivery/cndExpanded", false);
      oAppState.setProperty("/delivery/cncExpanded", false);
      oAppState.setProperty("/delivery/cnpExpanded", true);
      oAppState.setProperty("/delivery/methodTitle", sTitle);
      oAppState.setProperty("/delivery/methodSubtitle", sSubtitle);
      oAppState.setProperty("/delivery/deliveryType", this.getText("deliveryTypeWarehouse"));
      oAppState.setProperty("/review/shippingDetails/deliveryMethod", sTitle);
      var oPoint = oAppState.getProperty("/delivery/pickupPoint");
      if (oPoint && (oPoint.BopisSite || oPoint.pointName)) {
        oAppState.setProperty("/review/shippingDetails/shipTo", oPoint.displayText || oPoint.BopisSite || oPoint.pointName);
        oAppState.setProperty("/review/shippingDetails/address", oPoint.location || "");
      }
      if (!this._bBopisLoaded || (oAppState.getProperty("/delivery/pickupPoints") || []).length === 0) {
        this._loadBopisSet(true);
      }
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      MessageToast.show(this.getText("deliveryMethodSelectedToast", [sTitle]));
    },

    _loadBopisSet: function (bForceRefresh) {
      if (this._oBopisLoadPromise && !bForceRefresh) {
        return this._oBopisLoadPromise;
      }

      var oAppStatePre = this.getModel("appState");
      if (oAppStatePre) {
        var aExisting = oAppStatePre.getProperty("/delivery/pickupPoints") || [];
        var bHasStaleItems = aExisting.some(function (p) { return !p || !p.BopisSite; });
        if (bHasStaleItems) {
          oAppStatePre.setProperty("/delivery/pickupPoints", []);
          oAppStatePre.setProperty("/delivery/pickupPoint", {
            pointId: "",
            pointName: "",
            BopisSite: "",
            Store: "",
            displayText: "",
            SalesOrg: "",
            Priority: "",
            location: "",
            distance: ""
          });
        }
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
            var oAppState = that.getModel("appState");
            if (oAppState) {
              oAppState.setProperty("/delivery/pickupPoints", aPoints);
              var sCurrentId = String(
                oAppState.getProperty("/delivery/pickupPoint/BopisSite") ||
                oAppState.getProperty("/delivery/pickupPoint/pointId") ||
                ""
              ).trim();
              var oMatched = sCurrentId ? aPoints.find(function (p) {
                return p.BopisSite === sCurrentId || p.pointId === sCurrentId;
              }) : null;
              if (!oMatched && aPoints.length > 0) {
                var sDefaultStore = String(oAppState.getProperty("/defaultSite") || "").trim().toUpperCase();
                if (sDefaultStore) {
                  oMatched = aPoints.find(function (p) {
                    return String(p.Store || "").trim().toUpperCase() === sDefaultStore;
                  }) || null;
                }
                if (!oMatched) {
                  oMatched = aPoints[0];
                }
              }
              if (oMatched) {
                that._applyBopisSelection(oMatched, true);
              } else if (aPoints.length === 0) {
                oAppState.setProperty("/delivery/pickupPoint", {
                  pointId: "",
                  pointName: "",
                  BopisSite: "",
                  Store: "",
                  displayText: "",
                  SalesOrg: "",
                  Priority: "",
                  location: "",
                  distance: ""
                });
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

    _applyBopisSelection: function (oPoint, bSilent) {
      var oAppState = this.getModel("appState");
      if (!oAppState || !oPoint) {
        return;
      }
      oAppState.setProperty("/delivery/pickupPoint", Object.assign({}, oPoint));
      if (String(oAppState.getProperty("/delivery/methodKey") || "").toUpperCase() === "CNP") {
        oAppState.setProperty("/review/shippingDetails/shipTo", oPoint.displayText || oPoint.BopisSite || oPoint.pointName || "");
        oAppState.setProperty("/review/shippingDetails/address", oPoint.location || "");
      }
      this.updateCartSourcingEvaluation();
      if (!bSilent) {
        MessageToast.show(this.getText("pickupPointSelectedToast", [oPoint.displayText || oPoint.BopisSite || oPoint.pointName]));
      }
    },

    onCollectionStoreChange: function (oEvent) {
      var oItem = oEvent.getParameter("selectedItem");
      if (!oItem) {
        return;
      }
      var sKey = oItem.getKey();
      var oAppState = this.getModel("appState");
      var aStores = oAppState.getProperty("/delivery/collectionStores") || [];
      var oStore = aStores.find(function (s) {
        return s.storeId === sKey;
      });
      if (oStore) {
        oAppState.setProperty("/delivery/collectionStore", Object.assign({}, oStore));
        oAppState.setProperty("/review/shippingDetails/shipTo", oStore.storeName);
        oAppState.setProperty("/review/shippingDetails/address", oStore.address);
        this.updateCartSourcingEvaluation();
        MessageToast.show(this.getText("storeSelectedToast", [oStore.storeName]));
      }
    },

    onPickupPointChange: function (oEvent) {
      var oItem = oEvent.getParameter("selectedItem");
      if (!oItem) {
        return;
      }
      var sKey = oItem.getKey();
      var oAppState = this.getModel("appState");
      var aPoints = oAppState.getProperty("/delivery/pickupPoints") || [];
      var oPoint = aPoints.find(function (p) {
        return p.BopisSite === sKey || p.pointId === sKey;
      });
      if (oPoint) {
        this._applyBopisSelection(oPoint, false);
      }
    },

    onDeliveryMethodStepActivate: function (oEvent) {
      this.onWizardStepActivate(oEvent);
      var oAppState = this.getModel("appState");
      if (oAppState) {
        oAppState.setProperty("/deliveryValidationPassed", false);
        oAppState.setProperty("/deliveryValidationNotice", "");
        oAppState.setProperty("/deliveryValidationNotices", []);
        var aLoadedMethods = oAppState.getProperty("/delivery/deliveryMethods") || [];
        if (!this._bDeliveryMethodsLoaded || aLoadedMethods.length === 0) {
          this._loadDeliveryMethodSet(true);
        } else {
          this._renderDeliveryMethodAccordion();
        }
        var aLoadedBopis = oAppState.getProperty("/delivery/pickupPoints") || [];
        if (!this._bBopisLoaded || aLoadedBopis.length === 0) {
          this._loadBopisSet(true);
        }
        var sActiveMethod = String(oAppState.getProperty("/delivery/methodKey") || "CND").toUpperCase();
        oAppState.setProperty("/delivery/cndExpanded", sActiveMethod === "CND");
        oAppState.setProperty("/delivery/cncExpanded", sActiveMethod === "CNC");
        oAppState.setProperty("/delivery/cnpExpanded", sActiveMethod === "CNP");
        if ((oAppState.getProperty("/delivery/shipToOptions") || []).length === 0) {
          this._loadShipToSetByFunction("SH");
        }
      }
      this.updateCartSourcingEvaluation();
    },

    onRefreshSourcing: function () {
      this.updateCartSourcingEvaluation();
      MessageToast.show(this.getText("sourcingReevaluatedToast"));
    },

    /**
     * Sourcing Logic Engine based on SRS V3.3 Decision Table:
     * Evaluates all cart items against the currently selected delivery method (CND, CNC, CNP)
     */
    updateCartSourcingEvaluation: function () {
      var oAppState = this.getModel("appState");
      if (!oAppState) return;
      var that = this;

      var sMethod = oAppState.getProperty("/delivery/methodKey") || "CND";
      var aCart = oAppState.getProperty("/cart") || [];
      var oStore = oAppState.getProperty("/delivery/collectionStore") || { storeName: this.getText("storeCenturionLifestyle") };
      var oPoint = oAppState.getProperty("/delivery/pickupPoint") || { pointName: this.getText("bopisCenturionLockerHub") };
      var sAddress = oAppState.getProperty("/delivery/deliveryAddress/formatted") || "12 Rivonia Road, Sandton, 2196";

      var nBlockingCount = 0;
      var nActionableCount = 0;

      aCart.forEach(function (item) {
        if (item.isSubItem || item.isValueAdd) {
          item.sourcingStatusText = that.getText("sourcingAttachedService");
          item.sourcingState = "None";
          item.sourcingActionText = that.getText("sourcingLinkedParentAction", [item.parentItem || ""]);
          item.routingTarget = that.getText("sourcingFulfilledParentTarget");
          item.isBlocking = false;
          item.mustRemove = false;
          item.canReduce = false;
          item.isSplit = false;
          item.isAssignedBaseDC = false;
          item.isReserved = false;
          item.sourcingTooltip = that.getText("sourcingAttachedService");
          return;
        }

        // Rule Note 1: Exclude NLAG items from OAA request
        if (item.itemCat === "NLAG" || item.articleStatus === "NLAG" || item.sourcingCode === "NLAG") {
          item.sourcingStatusText = that.getText("sourcingExcludedOaa");
          item.sourcingState = "None";
          item.sourcingActionText = that.getText("sourcingNlagAction");
          item.routingTarget = that.getText("sourcingDirectFulfillmentTarget");
          item.isBlocking = false;
          item.mustRemove = false;
          item.canReduce = false;
          item.isSplit = false;
          item.isAssignedBaseDC = false;
          item.isReserved = false;
          item.sourcingTooltip = that.getText("sourcingNlagTooltip");
          return;
        }

        // Skip sourcing when ArticleListSet sourcing field is explicitly not "Y" (e.g. "N")
        if (item.sourcing !== undefined && item.sourcing !== null && String(item.sourcing).trim() !== "" &&
            String(item.sourcing).trim().toUpperCase() !== "Y") {
          item.sourcingCode = "NO_SOURCING";
          item.sourcingStatusText = that.getText("sourcingNotRequiredStatus");
          item.sourcingState = "None";
          item.sourcingActionText = that.getText("sourcingNotRequiredAction");
          item.routingTarget = that.getText("sourcingDirectFulfillmentTarget");
          item.isBlocking = false;
          item.mustRemove = false;
          item.canReduce = false;
          item.isSplit = false;
          item.isAssignedBaseDC = false;
          item.isReserved = false;
          item.sourcingTooltip = that.getText("sourcingNotRequiredTooltip");
          return;
        }

        var sStatus = item.articleStatus || "M";
        var nAvail = (item.availableQty !== undefined) ? item.availableQty : (item.stock !== undefined ? item.stock : 10);
        var nReq = item.qty || 1;

        if (sMethod === "CND") {
          // ==========================================
          // CLICK & DELIVER (CND)
          // ==========================================
          if (nAvail === 0 || item.sourcingCode === "CND_F001_M" || item.sourcingCode === "CND_F001_NOT_M") {
            if (sStatus === "M") {
              // Row 2: F001 · No stock | M
              item.sourcingStatusText = that.getText("sourcingCndF001MStatus");
              item.sourcingState = "Warning";
              item.sourcingActionText = that.getText("sourcingCndF001MAction", [item.baseDC || "QL30"]);
              item.routingTarget = that.getText("sourcingBaseDcTarget", [item.baseDC || "QL30"]);
              item.sourcingTooltip = that.getText("sourcingCndF001MTooltip");
              item.isBlocking = false;
              item.mustRemove = false;
              item.canReduce = false;
              item.isSplit = false;
              item.isAssignedBaseDC = true;
              item.isReserved = false;
              nActionableCount++;
            } else {
              // Row 3: F001 · No stock | Not M
              item.sourcingStatusText = that.getText("sourcingCndF001NotMStatus");
              item.sourcingState = "Error";
              item.sourcingActionText = that.getText("sourcingCndF001NotMAction");
              item.routingTarget = that.getText("sourcingBlockedUnavailableTarget");
              item.sourcingTooltip = that.getText("sourcingCndF001NotMTooltip");
              item.isBlocking = true;
              item.mustRemove = true;
              item.canReduce = false;
              item.isSplit = false;
              item.isAssignedBaseDC = false;
              item.isReserved = false;
              nBlockingCount++;
            }
          } else if (nAvail < nReq || item.sourcingCode === "CND_F002_M" || item.sourcingCode === "CND_F002_NOT_M") {
            if (sStatus === "M") {
              // Row 4: F002 · Partial stock | M
              var nAvailToReserve = Math.min(nAvail, nReq);
              var nRemainder = nReq - nAvailToReserve;
              item.sourcingStatusText = that.getText("sourcingCndF002MStatus");
              item.sourcingState = "Information";
              item.sourcingActionText = that.getText("sourcingCndF002MAction", [nAvailToReserve, nRemainder, item.baseDC || "QL30"]);
              item.routingTarget = that.getText("sourcingCndF002MTarget", [nAvailToReserve, nRemainder, item.baseDC || "QL30"]);
              item.sourcingTooltip = that.getText("sourcingCndF002MTooltip");
              item.isBlocking = false;
              item.mustRemove = false;
              item.canReduce = false;
              item.isSplit = (nRemainder > 0);
              item.splitAvailQty = nAvailToReserve;
              item.splitRemainderQty = nRemainder;
              nActionableCount++;
            } else {
              // Row 5: F002 · Partial stock | Not M
              item.sourcingStatusText = that.getText("sourcingCndF002NotMStatus");
              item.sourcingState = "Error";
              item.sourcingActionText = that.getText("sourcingCndF002NotMAction");
              item.routingTarget = that.getText("sourcingBlockedRemoveTarget");
              item.sourcingTooltip = that.getText("sourcingCndF002NotMTooltip");
              item.isBlocking = true;
              item.mustRemove = true;
              item.canReduce = false;
              item.isSplit = false;
              nBlockingCount++;
            }
          } else {
            // Row 1: Full stock available | Any
            item.sourcingStatusText = that.getText("sourcingFullStockAvailable");
            item.sourcingState = "Success";
            item.sourcingActionText = that.getText("sourcingCndFullAction", [nReq, item.site || "M001", item.shippingPoint || "SP-01"]);
            item.routingTarget = that.getText("sourcingOaaSourceTarget", [item.site || "M001", item.shippingPoint || "SP-01"]);
            item.sourcingTooltip = that.getText("sourcingCndFullTooltip");
            item.isBlocking = false;
            item.mustRemove = false;
            item.canReduce = false;
            item.isSplit = false;
            item.isReserved = true;
            item.isAssignedBaseDC = false;
          }
        } else if (sMethod === "CNC") {
          // ==========================================
          // STORE COLLECTION (CNC)
          // ==========================================
          if (nAvail === 0 || item.sourcingCode === "NO_LOCATION" || item.sourcingCode === "CND_F001_NOT_M" || item.sourcingCode === "CND_F001_M") {
            if (sStatus === "M" || item.articleStatus === "M") {
              // F001 · No stock | M -> Allow user to proceed via Base DC
              item.sourcingStatusText = that.getText("sourcingAssignedBaseDcStatus");
              item.sourcingState = "Information";
              item.sourcingActionText = that.getText("sourcingCndF001MAction", [item.baseDC || "QL30"]);
              item.routingTarget = that.getText("sourcingBaseDcTarget", [item.baseDC || "QL30"]);
              item.sourcingTooltip = that.getText("sourcingBaseDcTooltip");
              item.isBlocking = false;
              item.mustRemove = false;
              item.canReduce = false;
              item.isSplit = false;
              item.isAssignedBaseDC = true;
              item.isReserved = false;
              nActionableCount++;
            } else {
              // Row 10: Store Collection | No stock / No eligible store location
              item.sourcingStatusText = that.getText("sourcingNoStockAtStoreStatus");
              item.sourcingState = "Error";
              item.sourcingActionText = that.getText("sourcingCncNoStockAction");
              item.routingTarget = that.getText("sourcingNoStoreEligibleTarget");
              item.sourcingTooltip = that.getText("sourcingCncF001Tooltip");
              item.isBlocking = true;
              item.mustRemove = true;
              item.canReduce = false;
              item.isSplit = false;
              nBlockingCount++;
            }
          } else if (nAvail < nReq || item.sourcingCode === "CNC_PARTIAL" || item.sourcingCode === "CND_F002_M" || item.sourcingCode === "CND_F002_NOT_M") {
            // Row 7: Store Collection CNC | F002 · Partial stock | Any
            var nAvailStore = Math.min(nAvail, nReq);
            item.sourcingStatusText = that.getText("sourcingCncPartialStatus");
            item.sourcingState = "Warning";
            item.sourcingActionText = that.getText("sourcingCncPartialAction", [nAvailStore]);
            item.routingTarget = that.getText("sourcingStoreOnHandTarget", [oStore.storeName || that.getText("storeDefaultS101Label"), nAvailStore]);
            item.sourcingTooltip = that.getText("sourcingCncF002Tooltip");
            item.canReduce = (nReq > nAvailStore && nAvailStore > 0);
            item.recommendedQty = nAvailStore;
            item.isBlocking = (nReq > nAvailStore);
            item.mustRemove = (nAvailStore === 0);
            item.isSplit = false;
            if (item.isBlocking) nBlockingCount++;
            nActionableCount++;
          } else {
            // Row 6: Store Collection CNC | Full stock available | Eligible articles
            var sStoreLabel = oStore.storeName || that.getText("storeDefaultS101Label");
            item.sourcingStatusText = that.getText("sourcingFullStockStoreStatus");
            item.sourcingState = "Success";
            item.sourcingActionText = that.getText("sourcingCncFullAction", [nReq, sStoreLabel]);
            item.routingTarget = that.getText("sourcingReservedTargetSuffix", [sStoreLabel]);
            item.sourcingTooltip = that.getText("sourcingCncFullTooltip");
            item.isBlocking = false;
            item.mustRemove = false;
            item.canReduce = false;
            item.isSplit = false;
            item.isReserved = true;
            item.isAssignedBaseDC = false;
          }
        } else if (sMethod === "CNP") {
          // ==========================================
          // BOPIS POINT (CNP)
          // ==========================================
          if (nAvail === 0 || item.sourcingCode === "NO_LOCATION" || item.sourcingCode === "CND_F001_NOT_M" || item.sourcingCode === "CND_F001_M") {
            if (sStatus === "M" || item.articleStatus === "M") {
              // F001 · No stock | M -> Allow user to proceed via Base DC
              item.sourcingStatusText = that.getText("sourcingAssignedBaseDcStatus");
              item.sourcingState = "Information";
              item.sourcingActionText = that.getText("sourcingCndF001MAction", [item.baseDC || "QL30"]);
              item.routingTarget = that.getText("sourcingBaseDcTarget", [item.baseDC || "QL30"]);
              item.sourcingTooltip = that.getText("sourcingBaseDcTooltip");
              item.isBlocking = false;
              item.mustRemove = false;
              item.canReduce = false;
              item.isSplit = false;
              item.isAssignedBaseDC = true;
              item.isReserved = false;
              nActionableCount++;
            } else {
              // Row 10: BOPIS | No stock / No eligible pickup hub
              item.sourcingStatusText = that.getText("sourcingNoStockAtHubStatus");
              item.sourcingState = "Error";
              item.sourcingActionText = that.getText("sourcingCnpNoStockAction");
              item.routingTarget = that.getText("sourcingNoPointEligibleTarget");
              item.sourcingTooltip = that.getText("sourcingCnpF001Tooltip");
              item.isBlocking = true;
              item.mustRemove = true;
              item.canReduce = false;
              item.isSplit = false;
              nBlockingCount++;
            }
          } else if (nAvail < nReq || item.sourcingCode === "CNP_PARTIAL" || item.sourcingCode === "CNC_PARTIAL" || item.sourcingCode === "CND_F002_M" || item.sourcingCode === "CND_F002_NOT_M") {
            // Row 9: BOPIS Point CNP | F002 · Partial stock | Any
            var nAvailHub = Math.min(nAvail, nReq);
            item.sourcingStatusText = that.getText("sourcingCnpPartialStatus");
            item.sourcingState = "Warning";
            item.sourcingActionText = that.getText("sourcingCnpPartialAction", [nAvailHub]);
            item.routingTarget = that.getText("sourcingHubAvailTarget", [oPoint.displayText || oPoint.BopisSite || oPoint.pointName || that.getText("bopisHubDefaultLabel"), nAvailHub]);
            item.sourcingTooltip = that.getText("sourcingCnpF002Tooltip");
            item.canReduce = (nReq > nAvailHub && nAvailHub > 0);
            item.recommendedQty = nAvailHub;
            item.isBlocking = (nReq > nAvailHub);
            item.mustRemove = (nAvailHub === 0);
            item.isSplit = false;
            if (item.isBlocking) nBlockingCount++;
            nActionableCount++;
          } else {
            // Row 8: BOPIS Point CNP | Full stock available | Eligible articles
            var sHubLabel = oPoint.displayText || oPoint.BopisSite || oPoint.pointName || that.getText("bopisHubDefaultLabel");
            item.sourcingStatusText = that.getText("sourcingFullStockHubStatus");
            item.sourcingState = "Success";
            item.sourcingActionText = that.getText("sourcingCnpFullAction", [nReq, sHubLabel]);
            item.routingTarget = that.getText("sourcingReservedTargetSuffix", [sHubLabel]);
            item.sourcingTooltip = that.getText("sourcingCnpFullTooltip");
            item.isBlocking = false;
            item.mustRemove = false;
            item.canReduce = false;
            item.isSplit = false;
            item.isReserved = true;
            item.isAssignedBaseDC = false;
          }
        }
      });

      var oSourcingSummary = {
        methodKey: sMethod,
        totalItems: aCart.filter(function (it) { return !it.isSubItem && !it.isValueAdd; }).length,
        blockingCount: nBlockingCount,
        actionableCount: nActionableCount,
        hasErrors: nBlockingCount > 0,
        statusState: nBlockingCount > 0 ? "Error" : (nActionableCount > 0 ? "Warning" : "Success"),
        statusTitle: nBlockingCount > 0
          ? this.getText("sourcingSummaryActionRequired", [nBlockingCount])
          : (nActionableCount > 0
              ? this.getText("sourcingSummaryVerified")
              : this.getText("sourcingSummaryAllSuccess")),
        statusDescription: nBlockingCount > 0
          ? this.getText("sourcingSummaryBlockingDesc")
          : (sMethod === "CND"
              ? this.getText("sourcingSummaryCndDesc", [sAddress])
              : (sMethod === "CNC"
                  ? this.getText("sourcingSummaryCncDesc", [oStore.storeName || this.getText("storeCenturionLifestyle")])
                  : this.getText("sourcingSummaryCnpDesc", [oPoint.displayText || oPoint.BopisSite || oPoint.pointName || this.getText("bopisHubDefaultLabel")])))
      };

      oAppState.setProperty("/sourcingSummary", oSourcingSummary);
      oAppState.setProperty("/cart", aCart);

      var bAddressUpdatePending = (sMethod === "CND") && (oAppState.getProperty("/delivery/deliveryAddressUpdatePending") === true);
      var bPassed = oAppState.getProperty("/deliveryValidationPassed") === true;
      if (nBlockingCount > 0 || bAddressUpdatePending) {
        bPassed = false;
        oAppState.setProperty("/deliveryValidationPassed", false);
      } else if (nBlockingCount === 0 && aCart.length > 0) {
        oAppState.setProperty("/deliveryValidationNotice", "");
        oAppState.setProperty("/deliveryValidationNotices", []);
      }

      var oStep5 = this.byId("stepDeliveryMethod");
      var oWizard = this.byId("salesOrderWizard");
      var bStep5Valid = (aCart.length > 0) && (nBlockingCount === 0) && !bAddressUpdatePending && bPassed;
      if (oStep5) {
        oStep5.setValidated(bStep5Valid);
        if (oWizard) {
          if (bStep5Valid) {
            oWizard.validateStep(oStep5);
          } else {
            oWizard.invalidateStep(oStep5);
          }
        }
      }
    },

    onRemoveSourcingItem: function (oEvent) {
      var oSource = oEvent.getSource();
      var oContext = oSource.getBindingContext("appState");
      if (!oContext) return;
      var oItem = oContext.getObject();
      var oAppState = this.getModel("appState");
      var aCart = oAppState.getProperty("/cart") || [];
      var aFiltered = aCart.filter(function (it) {
        return it.item !== oItem.item && it.parentItem !== oItem.item;
      });
      this._renumberCartItems(aFiltered);
      oAppState.setProperty("/cart", aFiltered);
      oAppState.setProperty("/cartCount", aFiltered.length);
      var aCurrentNotices = oAppState.getProperty("/deliveryValidationNotices") || [];
      oAppState.setProperty("/deliveryValidationNotices", aCurrentNotices.filter(function (n) {
        return n.itemKey !== oItem.item;
      }));
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      MessageToast.show(this.getText("sourcingRemovedItemToast", [oItem.name || oItem.item]));
    },

    onReduceQtyToAvailable: function (oEvent) {
      var oSource = oEvent.getSource();
      var oContext = oSource.getBindingContext("appState");
      if (!oContext) return;
      var oItem = oContext.getObject();
      var nNewQty = oItem.recommendedQty || oItem.availableQty || 1;
      oItem.qty = nNewQty;
      oItem.targetQty = nNewQty;
      var oAppState = this.getModel("appState");
      var aCurrentNotices = oAppState.getProperty("/deliveryValidationNotices") || [];
      oAppState.setProperty("/deliveryValidationNotices", aCurrentNotices.filter(function (n) {
        return n.itemKey !== oItem.item;
      }));
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      MessageToast.show(this.getText("sourcingReducedQtyToast", [oItem.name || oItem.item, nNewQty]));
    },

    onSplitLineToBaseDC: function (oEvent) {
      var oSource = oEvent.getSource();
      var oContext = oSource.getBindingContext("appState");
      if (!oContext) return;
      var oItem = oContext.getObject();
      var nAvail = oItem.splitAvailQty || oItem.availableQty || 1;
      var nRemainder = oItem.splitRemainderQty || (oItem.qty - nAvail);
      if (nRemainder <= 0) return;

      oItem.qty = nAvail;
      oItem.targetQty = nAvail;
      oItem.isSplit = false;
      oItem.isReserved = true;

      var oAppState = this.getModel("appState");
      var aCart = oAppState.getProperty("/cart") || [];
      var nIdx = aCart.indexOf(oItem);

      var oRemainderLine = {
        item: oItem.item + "B",
        articleId: oItem.articleId,
        targetQty: nRemainder,
        qty: nRemainder,
        um: oItem.um || "EA",
        description: this.getText("baseDcRemainderSuffix", [oItem.name]),
        name: this.getText("baseDcRemainderSuffix", [oItem.name]),
        productNo: (oItem.productNo || "") + "-REM",
        valueAdds: "-",
        pricePerUnit: oItem.pricePerUnit || oItem.netPrice,
        netPrice: oItem.netPrice,
        itemPrice: +(nRemainder * oItem.netPrice).toFixed(2),
        netValue: +(nRemainder * oItem.netPrice).toFixed(2),
        salesPersonId: oItem.salesPersonId || "",
        site: oItem.site || this._getResolvedSite(oItem.articleId),
        itemCat: oItem.itemCat || "TAN",
        itemCategories: oItem.itemCategories || [],
        extendedGuarantee: "-",
        rejReason: "",
        rejReasons: [],
        discountPct: 0,
        hasCondition: false,
        conditionText: "",
        isSubItem: false,
        articleStatus: "M",
        sourcingIdentifier: this.getText("sourcingRemainderIdentifier"),
        sourcingCode: "CND_F001_M",
        availableQty: 0,
        stock: 0,
        baseDC: oItem.baseDC || "QL30",
        oaaSource: this.getText("sourcingBaseDcTarget", [oItem.baseDC || "QL30"]),
        shippingPoint: "SP-QL30",
        sourcingStatusText: this.getText("sourcingBaseDcRemainderStatus"),
        sourcingState: "Warning",
        sourcingActionText: this.getText("sourcingBaseDcSplitAction"),
        routingTarget: this.getText("sourcingBaseDcTargetPrefix", [oItem.baseDC || "QL30"]),
        isAssignedBaseDC: true,
        isSplit: false,
        isBlocking: false,
        mustRemove: false,
        canReduce: false,
        isReserved: false
      };

      if (nIdx >= 0) {
        aCart.splice(nIdx + 1, 0, oRemainderLine);
      } else {
        aCart.push(oRemainderLine);
      }

      oAppState.setProperty("/cart", aCart);
      oAppState.setProperty("/cartCount", aCart.length);
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      MessageToast.show(this.getText("sourcingLineSplitToast", [nAvail, nRemainder]));
    },

    onAutoResolveSourcingIssues: function () {
      var oAppState = this.getModel("appState");
      var aCart = oAppState.getProperty("/cart") || [];
      var aResolvedCart = [];
      var that = this;

      aCart.forEach(function (item) {
        if (item.mustRemove) {
          // Rule: Remove affected item from cart
          return;
        }
        if (item.canReduce) {
          // Rule: Reduce quantity to available amount
          item.qty = item.recommendedQty || item.availableQty || 1;
          item.targetQty = item.qty;
          aResolvedCart.push(item);
          return;
        }
        if (item.isSplit && item.splitRemainderQty > 0) {
          // Rule: Split line into reservable OAA and Base DC remainder line
          var nAvail = item.splitAvailQty || item.availableQty || 1;
          var nRem = item.splitRemainderQty;
          item.qty = nAvail;
          item.targetQty = nAvail;
          item.isSplit = false;
          item.isReserved = true;
          aResolvedCart.push(item);

          var oRemainder = Object.assign({}, item, {
            item: item.item + "B",
            name: that.getText("baseDcRemainderSuffix", [item.name]),
            description: that.getText("baseDcRemainderSuffix", [item.description]),
            qty: nRem,
            targetQty: nRem,
            availableQty: 0,
            stock: 0,
            sourcingIdentifier: that.getText("sourcingRemainderIdentifier"),
            sourcingCode: "CND_F001_M",
            sourcingStatusText: that.getText("sourcingBaseDcRemainderStatus"),
            sourcingState: "Warning",
            sourcingActionText: that.getText("sourcingBaseDcAutoResolveAction"),
            routingTarget: that.getText("sourcingBaseDcTargetPrefix", [item.baseDC || "QL30"]),
            isAssignedBaseDC: true,
            isSplit: false,
            isBlocking: false,
            mustRemove: false,
            canReduce: false,
            isReserved: false
          });
          aResolvedCart.push(oRemainder);
          return;
        }
        aResolvedCart.push(item);
      });

      oAppState.setProperty("/cart", aResolvedCart);
      oAppState.setProperty("/cartCount", aResolvedCart.length);
      this.recalculateTotals();
      this.updateCartSourcingEvaluation();
      oAppState.setProperty("/deliveryValidationPassed", true);
      oAppState.setProperty("/deliveryValidationNotice", "");
      var oStep5Resolved = this.byId("stepDeliveryMethod");
      var oWizardResolved = this.byId("salesOrderWizard");
      if (oStep5Resolved) {
        oStep5Resolved.setValidated(true);
        if (oWizardResolved) {
          oWizardResolved.validateStep(oStep5Resolved);
        }
      }
    },

    _generateOaaExternalIdBase64: function () {
      var aDigits = [];
      if (typeof window !== "undefined" && window.crypto && typeof window.crypto.getRandomValues === "function") {
        var aRand = new Uint32Array(16);
        window.crypto.getRandomValues(aRand);
        aDigits.push(String((aRand[0] % 9) + 1));
        for (var i = 1; i < 16; i++) {
          aDigits.push(String(aRand[i] % 10));
        }
      } else {
        aDigits.push(String(Math.floor(Math.random() * 9) + 1));
        for (var j = 1; j < 16; j++) {
          aDigits.push(String(Math.floor(Math.random() * 10)));
        }
      }
      var sUuid16 = aDigits.join("");

      var sHex = "";
      if (typeof BigInt === "function") {
        sHex = BigInt(sUuid16).toString(16);
      } else {
        // Long-division base 10 -> base 16 fallback for exact 16-digit conversion
        var aDec = sUuid16.split("").map(function (c) { return parseInt(c, 10); });
        var aHex = [];
        while (aDec.length > 0) {
          var nRem = 0;
          var aNext = [];
          for (var k = 0; k < aDec.length; k++) {
            var nCur = nRem * 10 + aDec[k];
            var nQ = Math.floor(nCur / 16);
            nRem = nCur % 16;
            if (aNext.length > 0 || nQ > 0) {
              aNext.push(nQ);
            }
          }
          aHex.unshift(nRem.toString(16));
          aDec = aNext;
        }
        sHex = aHex.join("") || "0";
      }

      if (sHex.length % 2 !== 0) {
        sHex = "0" + sHex;
      }

      var sBinary = "";
      for (var m = 0; m < sHex.length; m += 2) {
        sBinary += String.fromCharCode(parseInt(sHex.substr(m, 2), 16));
      }
      return window.btoa(sBinary);
    },

    _resolveOaaRegionCode: function (sRawRegion) {
      var sVal = String(sRawRegion || "").trim();
      if (!sVal) {
        return "";
      }
      var oDropdownsModel = this.getView() && this.getView().getModel("dropdowns");
      var aProvinces = (oDropdownsModel && oDropdownsModel.getProperty("/province")) || [];
      var sUpper = sVal.toUpperCase();
      for (var i = 0; i < aProvinces.length; i++) {
        var oProv = aProvinces[i] || {};
        var sKey = String(oProv.key || "").trim();
        var sText = String(oProv.text || "").trim();
        if (sKey && sKey.toUpperCase() === sUpper) {
          return sKey.slice(0, 3);
        }
        if (sText && sText.toUpperCase() === sUpper && sKey) {
          return sKey.slice(0, 3);
        }
      }
      var mZaProvinceCodes = {
        "EASTERN CAPE": "EC",
        "FREE STATE": "FS",
        "GAUTENG": "GP",
        "KWAZULU-NATAL": "KZN",
        "KWAZULU NATAL": "KZN",
        "LIMPOPO": "LP",
        "MPUMALANGA": "MP",
        "NORTHERN CAPE": "NC",
        "NORTH WEST": "NW",
        "WESTERN CAPE": "WC"
      };
      if (mZaProvinceCodes[sUpper]) {
        return mZaProvinceCodes[sUpper];
      }
      return sVal.slice(0, 3);
    },

    _buildOaaSourcingJsonPayload: function () {
      var oAppState = this.getModel("appState");
      var sExternalId = this._generateOaaExternalIdBase64();
      if (oAppState) {
        oAppState.setProperty("/delivery/oaaExternalId", sExternalId);
      }
      var oDelivery = (oAppState && oAppState.getProperty("/delivery")) || {};
      var oCustomer = (oAppState && oAppState.getProperty("/customer")) || {};
      var oPricing = (oAppState && oAppState.getProperty("/pricing")) || {};
      var aCart = (oAppState && oAppState.getProperty("/cart")) || [];
      var oShipToAddr = oDelivery.shipToAddress || {};
      var sMethodKey = String(oDelivery.methodKey || "CND").trim().toUpperCase();
      var mMethodToVsbed = { "CND": "01", "CNC": "02", "CNP": "03" };
      var sVsbed = String(oDelivery.vsbed || mMethodToVsbed[sMethodKey] || "01").trim().slice(0, 2);

      var oAddr = oDelivery.deliveryAddress || oDelivery.address || {};
      if (!oAddr || (!oAddr.postalCode && !oAddr.poBox && !oAddr.city && !oAddr.street && !oAddr.latitude)) {
        oAddr = oCustomer.address || {};
      }

      var sOaaProfileId = String(oDelivery.oaaProfileId || "").trim().slice(0, 5);
      var sChannelId = String(oDelivery.oaaChannelId || "SO20").trim().slice(0, 5);
      var sOrderId = String((oAppState && oAppState.getProperty("/orderFinal/salesOrderNo")) || "").trim().slice(0, 10);
      var sShippingMethod = String(oDelivery.shipping || oDelivery.shippingMethod || "STANDARD").trim().slice(0, 30);
      var sGrossValue = Number(oPricing.totalWithDelivery || oPricing.total || oPricing.netValue || 0).toFixed(3);
      var sShipValue = Number(oPricing.deliveryFee || 0).toFixed(3);

      var sCity1 = String(
        oAddr.city || oShipToAddr.city || (oCustomer.address && oCustomer.address.city) || ""
      ).trim().slice(0, 40);
      var sRegion = this._resolveOaaRegionCode(
        oAddr.region || oAddr.province || oShipToAddr.state || (oCustomer.address && (oCustomer.address.region || oCustomer.address.province)) || ""
      );
      var sPostCode1 = String(
        oAddr.postalCode || oShipToAddr.postalCode || (oCustomer.address && oCustomer.address.postalCode) || ""
      ).trim().slice(0, 10);
      var sPoBox = String(
        oAddr.poBox || oShipToAddr.poBox || (oCustomer.address && oCustomer.address.poBox) || ""
      ).trim().slice(0, 10);
      var bUseStrictSelectedCoords = oDelivery.userSelectedShipTo === true || oDelivery.deliveryAddressCapturedViaDialog === true;
      var sLat = String(
        oAddr.latitude || oShipToAddr.latitude || (!bUseStrictSelectedCoords && oCustomer.address && oCustomer.address.latitude) || ""
      ).trim();
      var sLng = String(
        oAddr.longitude || oShipToAddr.longitude || (!bUseStrictSelectedCoords && oCustomer.address && oCustomer.address.longitude) || ""
      ).trim();
      var sCoords = (sLat && sLng) ? (sLat + "," + sLng).slice(0, 40) : "";
      var sDeliServType = sMethodKey.slice(0, 4);

      var aCartitemsPayload = aCart.reduce(function (aAcc, oItem) {
        if (!oItem || oItem.isSubItem || oItem.isValueAdd) {
          return aAcc;
        }
        if (oItem.itemCat === "NLAG" || oItem.articleStatus === "NLAG" || oItem.sourcingCode === "NLAG") {
          return aAcc;
        }
        if (!this._isSourcingRequiredForItem(oItem)) {
          return aAcc;
        }
        var sArticleId = String(
          oItem.articleId || oItem.artnumber || oItem.ArticleId || oItem.articleNumber || oItem.id || ""
        ).trim().slice(0, 40);
        if (!sArticleId) {
          return aAcc;
        }
        var nQty = Number(oItem.qty || oItem.targetQty || 1);
        var sQuantity = isNaN(nQty) ? "1" : String(nQty);
        var sUnitSap = String(oItem.um || oItem.unit || "EA").trim().slice(0, 3);
        aAcc.push({
          ExternalId: sExternalId,
          ArticleId: sArticleId,
          Quantity: sQuantity,
          UnitSap: sUnitSap
        });
        return aAcc;
      }.bind(this), []);

      return {
        ExternalId: sExternalId,
        OaaProfileId: sOaaProfileId,
        ChannelId: sChannelId,
        ExecAllStrategies: Boolean(oDelivery.oaaExecAllStrategies),
        Reserve: Boolean(oDelivery.oaaReserve),
        ExitAfterFirstSuccBo: Boolean(oDelivery.oaaExitAfterFirstSuccBo),
        CartSet: [
          {
            ExternalId: sExternalId,
            OrderId: sOrderId,
            ShippingMethod: sShippingMethod,
            ShippingCondition: sVsbed,
            DocumentGrossValue: sGrossValue,
            DocumentShipValue: sShipValue,
            DocumentCurrencyIsoCode: "ZAR",
            DocumentCurrency: "ZAR",
            DummyCartIncl: "",
            CartitemsSet: aCartitemsPayload,
            DeliveryAddressSet: [
              {
                ExternalId: sExternalId,
                City1: sCity1,
                Region: sRegion,
                PostCode1: sPostCode1,
                PoBox: sPoBox,
                StrSuppl2: sCoords,
                DeliServType: sDeliServType
              }
            ]
          }
        ],
        responseSet: [
          {}
        ]
      };
    },

    _parseOaaSourcingResponse: function (sRawText) {
      var sText = String(sRawText || "").trim();
      if (!sText) {
        return {};
      }
      if (sText.charAt(0) === "{") {
        try {
          var oParsed = JSON.parse(sText);
          return (oParsed && oParsed.d && typeof oParsed.d === "object") ? oParsed.d : oParsed;
        } catch (e) {
          return {};
        }
      }
      if (sText.charAt(0) === "<") {
        var oRes = {};
        var oMatch = sText.match(/<(?:d:)?ReservationSuccessful[^>]*>([\s\S]*?)<\/(?:d:)?ReservationSuccessful>/i);
        if (oMatch) {
          oRes.ReservationSuccessful = String(oMatch[1] || "").trim();
        }
        return oRes;
      }
      return {};
    },

    _callOaaSourcingWrapper: function () {
      var oOaaModel = this._getOaaSourcingODataModel();
      var sServiceUrl = String(
        (oOaaModel && oOaaModel.sServiceUrl) || "/sap/opu/odata/sap/ZOAA_SOURCING_WRAPPER_SRV"
      ).replace(/\/+$/, "");
      var sEndpointUrl = sServiceUrl + "/requestSet";
      var oJsonPayload = this._buildOaaSourcingJsonPayload();
      var sJsonPayload = JSON.stringify(oJsonPayload);
      var that = this;

      var fnFetchCsrf = function (bForceHttpFetch) {
        return new Promise(function (resolve) {
          var sExisting = "";
          if (!bForceHttpFetch && oOaaModel) {
            if (typeof oOaaModel.getSecurityToken === "function") {
              sExisting = oOaaModel.getSecurityToken() || "";
            }
            if (!sExisting && oOaaModel.oHeaders) {
              sExisting = oOaaModel.oHeaders["x-csrf-token"] || oOaaModel.oHeaders["X-CSRF-Token"] || "";
            }
          }
          if (sExisting && !bForceHttpFetch) {
            resolve(sExisting);
            return;
          }
          var fnDoFetch = function () {
            jQuery.ajax({
              url: sServiceUrl + "/",
              type: "GET",
              headers: {
                "x-csrf-token": "Fetch",
                "Accept": "application/json"
              },
              success: function (_d, _s, oXhr) {
                var sTok = (oXhr && oXhr.getResponseHeader("x-csrf-token")) || "";
                resolve(sTok);
              },
              error: function (oXhr) {
                var sTok = (oXhr && oXhr.getResponseHeader && oXhr.getResponseHeader("x-csrf-token")) || "";
                resolve(sTok);
              }
            });
          };
          if (!bForceHttpFetch && oOaaModel && typeof oOaaModel.refreshSecurityToken === "function") {
            oOaaModel.refreshSecurityToken(
              function () {
                var sRefreshed = (typeof oOaaModel.getSecurityToken === "function") ? oOaaModel.getSecurityToken() : "";
                if (!sRefreshed && oOaaModel.oHeaders) {
                  sRefreshed = oOaaModel.oHeaders["x-csrf-token"] || oOaaModel.oHeaders["X-CSRF-Token"] || "";
                }
                if (sRefreshed) {
                  resolve(sRefreshed);
                } else {
                  fnDoFetch();
                }
              },
              function () {
                fnDoFetch();
              },
              true
            );
          } else {
            fnDoFetch();
          }
        });
      };

      var fnPost = function (sCsrfToken, bCanRetryCsrf) {
        return new Promise(function (resolve, reject) {
          var mHeaders = {
            "Accept": "application/json"
          };
          if (sCsrfToken) {
            mHeaders["x-csrf-token"] = sCsrfToken;
          }
          jQuery.ajax({
            url: sEndpointUrl,
            type: "POST",
            contentType: "application/json; charset=utf-8",
            dataType: "text",
            data: sJsonPayload,
            headers: mHeaders,
            success: function (sRawText, _sStatus, oXhr) {
              var oData = that._parseOaaSourcingResponse(sRawText);
              var sSapMsgHeader = oXhr && oXhr.getResponseHeader && oXhr.getResponseHeader("sap-message");
              if (sSapMsgHeader) {
                try {
                  var oSapMsg = JSON.parse(sSapMsgHeader);
                  if (oSapMsg && String(oSapMsg.severity || "").toLowerCase() === "error" && oSapMsg.message) {
                    reject({ message: oSapMsg.message });
                    return;
                  }
                } catch (e) {
                  // ignore non-JSON sap-message header
                }
              }
              var sEntityErr = that._extractBackendEntityError(oData, "");
              if (sEntityErr) {
                reject({ message: sEntityErr });
                return;
              }
              resolve(oData);
            },
            error: function (oXhr) {
              var sRequiredHeader = oXhr && oXhr.getResponseHeader && oXhr.getResponseHeader("x-csrf-token");
              if (bCanRetryCsrf && oXhr && oXhr.status === 403 && (!sRequiredHeader || /required/i.test(sRequiredHeader))) {
                fnFetchCsrf(true).then(function (sFreshToken) {
                  fnPost(sFreshToken, false).then(resolve, reject);
                });
                return;
              }
              reject(oXhr);
            }
          });
        });
      };

      return fnFetchCsrf(false).then(function (sToken) {
        return fnPost(sToken, true);
      });
    },

    _formatOaaAtpDate: function (vRawDate) {
      var fnPad2 = function (n) { return n < 10 ? "0" + n : String(n); };
      var fnToIsoDate = function (d) {
        return d.getFullYear() + "-" + fnPad2(d.getMonth() + 1) + "-" + fnPad2(d.getDate());
      };
      if (!vRawDate) {
        return fnToIsoDate(new Date());
      }
      if (vRawDate instanceof Date && !isNaN(vRawDate.getTime())) {
        return fnToIsoDate(vRawDate);
      }
      var sVal = String(vRawDate).trim();
      var oOdataDateMatch = sVal.match(/\/Date\((-?\d+)/);
      if (oOdataDateMatch) {
        var dOdata = new Date(parseInt(oOdataDateMatch[1], 10));
        if (!isNaN(dOdata.getTime())) {
          return fnToIsoDate(dOdata);
        }
      }
      var oIsoMatch = sVal.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (oIsoMatch) {
        return oIsoMatch[1] + "-" + oIsoMatch[2] + "-" + oIsoMatch[3];
      }
      var oCompactMatch = sVal.match(/^(\d{4})(\d{2})(\d{2})$/);
      if (oCompactMatch) {
        return oCompactMatch[1] + "-" + oCompactMatch[2] + "-" + oCompactMatch[3];
      }
      var dParsed = new Date(sVal);
      if (!isNaN(dParsed.getTime())) {
        return fnToIsoDate(dParsed);
      }
      return fnToIsoDate(new Date());
    },

    _isSourcingRequiredForItem: function (oItem) {
      if (!oItem || oItem.isSubItem || oItem.isValueAdd) {
        return false;
      }
      if (oItem.itemCat === "NLAG" || oItem.articleStatus === "NLAG" || oItem.sourcingCode === "NLAG") {
        return false;
      }
      var sSourcing = String(
        oItem.sourcing !== undefined && oItem.sourcing !== null
          ? oItem.sourcing
          : (oItem.Sourcing !== undefined && oItem.Sourcing !== null ? oItem.Sourcing : "")
      ).trim().toUpperCase();
      return sSourcing === "Y";
    },

    _resolveArticleStatusFromArticleListSet: function (oItem) {
      var that = this;
      if (!oItem) {
        return Promise.resolve("");
      }
      var bHasStatus = oItem.status !== undefined && oItem.status !== null;
      var bHasSourcing = oItem.sourcing !== undefined && oItem.sourcing !== null;
      if (bHasStatus && bHasSourcing) {
        return Promise.resolve(String(oItem.status).trim());
      }

      var sArticleId = String(oItem.articleId || oItem.artnumber || oItem.ArticleId || oItem.id || "").trim();
      var sNormArt = sArticleId.replace(/^0+/, "");

      var oView = this.getView();
      var oArtListModel = (oView && oView.getModel("artList")) || this.getModel("artList");
      var aCached = (oArtListModel && oArtListModel.getProperty("/results")) || [];
      for (var i = 0; i < aCached.length; i++) {
        var oCached = aCached[i] || {};
        var sCachedNum = String(oCached.articleNumber || oCached.articleId || "").trim();
        if (sCachedNum && (sCachedNum === sArticleId || (sNormArt && sCachedNum.replace(/^0+/, "") === sNormArt))) {
          if (oCached.sourcing !== undefined || oCached.Sourcing !== undefined) {
            oItem.sourcing = String(oCached.sourcing !== undefined ? oCached.sourcing : oCached.Sourcing).trim().toUpperCase();
            bHasSourcing = true;
          }
          if (oCached.status !== undefined || oCached.Status !== undefined) {
            var sCachedStatus = String(oCached.status !== undefined ? oCached.status : oCached.Status).trim();
            oItem.status = sCachedStatus;
            if (sCachedStatus) {
              oItem.articleStatus = sCachedStatus;
            }
            bHasStatus = true;
          }
          if (bHasStatus && bHasSourcing) {
            return Promise.resolve(String(oItem.status).trim());
          }
        }
      }

      var oODataModel = this._getSalesOrderManageODataModel();
      if (!oODataModel || typeof oODataModel.read !== "function" || !sArticleId) {
        return Promise.resolve(String(oItem.status !== undefined ? oItem.status : (oItem.articleStatus || "M")).trim());
      }

      var aFilters = [new Filter("search", FilterOperator.EQ, sArticleId)];
      var oFilterModel = oView && oView.getModel("filterModel");
      var sUserId = (oFilterModel && oFilterModel.getProperty("/userId")) ? String(oFilterModel.getProperty("/userId")).trim() : "";
      if (sUserId) {
        aFilters.push(new Filter("userId", FilterOperator.EQ, sUserId));
      }
      var oAppState = this.getModel("appState");
      var sBaseSite = String(oItem.origSite || oItem.site || oItem.delsite || this._getResolvedSite(sArticleId) || "").trim().split("|")[0].trim();
      var sOrderType = String((oAppState && oAppState.getProperty("/orderHeader/orderType")) || "").trim();
      var sSiteFilter = sBaseSite
        ? (sOrderType ? (sBaseSite + "|" + sOrderType) : sBaseSite)
        : (sOrderType ? ("|" + sOrderType) : "");
      if (sSiteFilter) {
        aFilters.push(new Filter("site", FilterOperator.EQ, sSiteFilter));
      }

      return new Promise(function (resolve) {
        oODataModel.read("/ArticleListSet", {
          filters: aFilters,
          success: function (oData) {
            var aRes = (oData && oData.results) ? oData.results : [];
            var oMatch = null;
            for (var j = 0; j < aRes.length; j++) {
              var sNum = String((aRes[j] && (aRes[j].articleNumber || aRes[j].articleId)) || "").trim();
              if (sNum && (sNum === sArticleId || (sNormArt && sNum.replace(/^0+/, "") === sNormArt))) {
                oMatch = aRes[j];
                break;
              }
            }
            if (!oMatch && aRes.length > 0) {
              oMatch = aRes[0];
            }
            if (oMatch && (oMatch.sourcing !== undefined || oMatch.Sourcing !== undefined)) {
              oItem.sourcing = String(oMatch.sourcing !== undefined ? oMatch.sourcing : oMatch.Sourcing).trim().toUpperCase();
            }
            if (oMatch && (oMatch.status !== undefined || oMatch.Status !== undefined)) {
              var sFoundStatus = String(oMatch.status !== undefined ? oMatch.status : oMatch.Status).trim();
              oItem.status = sFoundStatus;
              if (sFoundStatus) {
                oItem.articleStatus = sFoundStatus;
              }
              resolve(sFoundStatus);
              return;
            }
            resolve(String(oItem.status !== undefined ? oItem.status : (oItem.articleStatus || "M")).trim());
          },
          error: function () {
            resolve(String(oItem.status !== undefined ? oItem.status : (oItem.articleStatus || "M")).trim());
          }
        });
      });
    },

    _callBaseDcSet: function (oItem) {
      var oAppState = this.getModel("appState");
      var that = this;
      return this._loadOrgStructSet().then(function () {
        var oDelivery = (oAppState && oAppState.getProperty("/delivery")) || {};
        var oCustomer = (oAppState && oAppState.getProperty("/customer")) || {};
        var oShipToAddr = oDelivery.shipToAddress || {};
        var oAddr = oDelivery.deliveryAddress || oDelivery.address || {};
        if (!oAddr || (!oAddr.postalCode && !oAddr.city && !oAddr.street && !oAddr.latitude)) {
          oAddr = oCustomer.address || {};
        }

        var sDefaultSite = String((oAppState && oAppState.getProperty("/defaultSite")) || "").trim();
        var sStore = String(
          (oItem && (oItem.origSite || oItem.site || oItem.Site || oItem.delsite)) ||
          that._getResolvedSite(oItem && oItem.articleId) ||
          sDefaultSite ||
          ""
        ).trim();

        var oOrgFields = that._getOrgStructFields(oItem ? [oItem] : [], sStore || sDefaultSite);
        var sSalesOrg = String(
          oOrgFields.SalesOrganization ||
          (oAppState && oAppState.getProperty("/orderHeader/salesOrg")) ||
          oCustomer.salesOrg ||
          ""
        ).trim();

        var sPostalCode = String(
          oAddr.postalCode ||
          oShipToAddr.postalCode ||
          (oCustomer.address && oCustomer.address.postalCode) ||
          ""
        ).trim();

        var oBaseDcModel = that._getBaseDcODataModel();
        var sPath = "/BaseDcSet(SalesOrg='" + encodeURIComponent(sSalesOrg) +
          "',Store='" + encodeURIComponent(sStore) +
          "',PostalCode='" + encodeURIComponent(sPostalCode) + "')";

        return new Promise(function (resolve, reject) {
          oBaseDcModel.read(sPath, {
            success: function (oData) {
              var oRec = (oData && oData.d && typeof oData.d === "object") ? oData.d : (oData || {});
              var sBaseDcVal = String(oRec.BaseDcValue || "").trim();
              resolve(sBaseDcVal);
            },
            error: function (oErr) {
              reject(oErr);
            }
          });
        });
      });
    },

    _callOaaReservationWrapper: function (aReservationItems) {
      var oAppState = this.getModel("appState");
      var oDelivery = (oAppState && oAppState.getProperty("/delivery")) || {};
      var sExternalId = String(oDelivery.oaaExternalId || "").trim() || this._generateOaaExternalIdBase64();
      var sChannelId = String(oDelivery.oaaChannelId || "SO20").trim().slice(0, 5);
      var oApiModel = this._getOaaApiWrapperODataModel();
      var sServiceUrl = String(
        (oApiModel && oApiModel.sServiceUrl) || "/sap/opu/odata/sap/ZOAA_API_WRAPPER_SRV"
      ).replace(/\/+$/, "");
      var sEndpointUrl = sServiceUrl + "/ReservRequestSet";

      var oPayload = {
        Status: "C",
        ChannelId: sChannelId,
        ExternalId: sExternalId,
        MessagesSet: [],
        ItemsSet: aReservationItems
      };
      var sJsonPayload = JSON.stringify(oPayload);
      var that = this;

      var fnFetchCsrf = function (bForceHttpFetch) {
        return new Promise(function (resolve) {
          var sExisting = "";
          if (!bForceHttpFetch && oApiModel) {
            if (typeof oApiModel.getSecurityToken === "function") {
              sExisting = oApiModel.getSecurityToken() || "";
            }
            if (!sExisting && oApiModel.oHeaders) {
              sExisting = oApiModel.oHeaders["x-csrf-token"] || oApiModel.oHeaders["X-CSRF-Token"] || "";
            }
          }
          if (sExisting && !bForceHttpFetch) {
            resolve(sExisting);
            return;
          }
          var fnDoFetch = function () {
            jQuery.ajax({
              url: sServiceUrl + "/",
              type: "GET",
              headers: {
                "x-csrf-token": "Fetch",
                "Accept": "application/json"
              },
              success: function (_d, _s, oXhr) {
                resolve((oXhr && oXhr.getResponseHeader("x-csrf-token")) || "");
              },
              error: function (oXhr) {
                resolve((oXhr && oXhr.getResponseHeader && oXhr.getResponseHeader("x-csrf-token")) || "");
              }
            });
          };
          if (!bForceHttpFetch && oApiModel && typeof oApiModel.refreshSecurityToken === "function") {
            oApiModel.refreshSecurityToken(
              function () {
                var sRefreshed = (typeof oApiModel.getSecurityToken === "function") ? oApiModel.getSecurityToken() : "";
                if (!sRefreshed && oApiModel.oHeaders) {
                  sRefreshed = oApiModel.oHeaders["x-csrf-token"] || oApiModel.oHeaders["X-CSRF-Token"] || "";
                }
                if (sRefreshed) {
                  resolve(sRefreshed);
                } else {
                  fnDoFetch();
                }
              },
              function () {
                fnDoFetch();
              },
              true
            );
          } else {
            fnDoFetch();
          }
        });
      };

      var fnPost = function (sCsrfToken, bCanRetryCsrf) {
        return new Promise(function (resolve, reject) {
          var mHeaders = {
            "Accept": "application/json"
          };
          if (sCsrfToken) {
            mHeaders["x-csrf-token"] = sCsrfToken;
          }
          jQuery.ajax({
            url: sEndpointUrl,
            type: "POST",
            contentType: "application/json; charset=utf-8",
            dataType: "text",
            data: sJsonPayload,
            headers: mHeaders,
            success: function (sRawText, _sStatus, oXhr) {
              var oData = that._parseOaaSourcingResponse(sRawText);
              var sSapMsgHeader = oXhr && oXhr.getResponseHeader && oXhr.getResponseHeader("sap-message");
              if (sSapMsgHeader) {
                try {
                  var oSapMsg = JSON.parse(sSapMsgHeader);
                  if (oSapMsg && String(oSapMsg.severity || "").toLowerCase() === "error" && oSapMsg.message) {
                    reject({ message: oSapMsg.message });
                    return;
                  }
                } catch (e) {
                  // ignore non-JSON sap-message header
                }
              }
              var aMessages = (oData && oData.MessagesSet && (oData.MessagesSet.results || oData.MessagesSet)) || [];
              if (Array.isArray(aMessages)) {
                for (var k = 0; k < aMessages.length; k++) {
                  var oMsg = aMessages[k] || {};
                  var sMsgType = String(oMsg.Type || "").trim().toUpperCase();
                  if ((sMsgType === "E" || sMsgType === "A") && oMsg.Message) {
                    reject({ message: String(oMsg.Message).trim() });
                    return;
                  }
                }
              }
              var sEntityErr = that._extractBackendEntityError(oData, "");
              if (sEntityErr) {
                reject({ message: sEntityErr });
                return;
              }
              resolve(oData);
            },
            error: function (oXhr) {
              var sRequiredHeader = oXhr && oXhr.getResponseHeader && oXhr.getResponseHeader("x-csrf-token");
              if (bCanRetryCsrf && oXhr && oXhr.status === 403 && (!sRequiredHeader || /required/i.test(sRequiredHeader))) {
                fnFetchCsrf(true).then(function (sFreshToken) {
                  fnPost(sFreshToken, false).then(resolve, reject);
                });
                return;
              }
              reject(oXhr);
            }
          });
        });
      };

      return fnFetchCsrf(false).then(function (sToken) {
        return fnPost(sToken, true);
      });
    },

    _base64ToHex: function (sBase64) {
      var sClean = String(sBase64 || "").replace(/\s+/g, "");
      if (!sClean) {
        return "";
      }
      var sBin = "";
      try {
        sBin = atob(sClean);
      } catch (e) {
        return "";
      }
      var sHex = "";
      for (var i = 0; i < sBin.length; i++) {
        var sByte = sBin.charCodeAt(i).toString(16).toUpperCase();
        sHex += sByte.length < 2 ? "0" + sByte : sByte;
      }
      return sHex;
    },

    _callOaaUpdateResReqWrapper: function (sSalesOrderNo) {
      var oAppState = this.getModel("appState");
      var oDelivery = (oAppState && oAppState.getProperty("/delivery")) || {};
      var sExternalId = String(oDelivery.oaaExternalId || "").trim() || this._generateOaaExternalIdBase64();
      var sExternalIdHex = this._base64ToHex(sExternalId);
      var sChannelId = String(oDelivery.oaaChannelId || "SO20").trim().slice(0, 5);
      var sConsumerId = String(oDelivery.oaaConsumerId || (oAppState && oAppState.getProperty("/defaultSite")) || "").trim().slice(0, 5);
      var sStatus = String(oDelivery.oaaUpdateResStatus || "O").trim().slice(0, 1);
      var sOrderId = String(sSalesOrderNo || "").trim().slice(0, 10);

      var oUpdateModel = this._getOaaUpdateWrapperODataModel();
      var sPath = "/UpdateResReqSet";

      var oPayload = {
        Orderid: sOrderId,
        Status: sStatus,
        Consumerid: sConsumerId,
        Channelid: sChannelId,
        Externalid: sExternalId,
        MessagesSet:[]
      };
      var that = this;

      return new Promise(function (resolve, reject) {
        oUpdateModel.create(sPath, oPayload, {
          merge: false,
          headers: {
            "Accept": "application/json"
          },
          success: function (oData, oResponse) {
            var sSapMsgHeader = oResponse && oResponse.headers && (oResponse.headers["sap-message"] || oResponse.headers["SAP-Message"]);
            if (sSapMsgHeader) {
              try {
                var oSapMsg = JSON.parse(sSapMsgHeader);
                if (oSapMsg && String(oSapMsg.severity || "").toLowerCase() === "error" && oSapMsg.message) {
                  reject({ message: oSapMsg.message });
                  return;
                }
              } catch (e) {
                // ignore non-JSON sap-message header
              }
            }
            var aMessages = (oData && oData.MessagesSet && (oData.MessagesSet.results || oData.MessagesSet)) || [];
            if (Array.isArray(aMessages)) {
              for (var k = 0; k < aMessages.length; k++) {
                var oMsg = aMessages[k] || {};
                var sMsgType = String(oMsg.Type || "").trim().toUpperCase();
                if ((sMsgType === "E" || sMsgType === "A") && oMsg.Message) {
                  reject({ message: String(oMsg.Message).trim() });
                  return;
                }
              }
            }
            var sEntityErr = that._extractBackendEntityError(oData, "");
            if (sEntityErr) {
              reject({ message: sEntityErr });
              return;
            }
            resolve(oData);
          },
          error: function (oError) {
            reject(oError);
          }
        });
      });
    },

    _updateSourcingSummaryFromCart: function (aCart) {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return;
      }
      var sMethod = String(oAppState.getProperty("/delivery/methodKey") || "CND").toUpperCase();
      var oStore = oAppState.getProperty("/delivery/collectionStore") || { storeName: this.getText("storeCenturionLifestyle") };
      var oPoint = oAppState.getProperty("/delivery/pickupPoint") || { pointName: this.getText("bopisCenturionLockerHub") };
      var sAddress = oAppState.getProperty("/delivery/deliveryAddress/formatted") || "";

      var nBlockingCount = 0;
      var nActionableCount = 0;
      (aCart || []).forEach(function (it) {
        if (!it || it.isSubItem || it.isValueAdd) {
          return;
        }
        if (it.isBlocking || it.mustRemove || it.canReduce) {
          nBlockingCount++;
        } else if (it.isAssignedBaseDC || it.isReserved) {
          nActionableCount++;
        }
      });

      oAppState.setProperty("/sourcingSummary", {
        methodKey: sMethod,
        totalItems: (aCart || []).filter(function (it) { return it && !it.isSubItem && !it.isValueAdd; }).length,
        blockingCount: nBlockingCount,
        actionableCount: nActionableCount,
        hasErrors: nBlockingCount > 0,
        statusState: nBlockingCount > 0 ? "Error" : (nActionableCount > 0 ? "Warning" : "Success"),
        statusTitle: nBlockingCount > 0
          ? this.getText("sourcingSummaryActionRequired", [nBlockingCount])
          : (nActionableCount > 0
              ? this.getText("sourcingSummaryVerified")
              : this.getText("sourcingSummaryAllSuccess")),
        statusDescription: nBlockingCount > 0
          ? this.getText("sourcingSummaryBlockingDesc")
          : (sMethod === "CND"
              ? this.getText("sourcingSummaryCndDesc", [sAddress])
              : (sMethod === "CNC"
                  ? this.getText("sourcingSummaryCncDesc", [oStore.storeName || this.getText("storeCenturionLifestyle")])
                  : this.getText("sourcingSummaryCnpDesc", [oPoint.displayText || oPoint.BopisSite || oPoint.pointName || this.getText("bopisHubDefaultLabel")])))
      });
    },

    onDeliveryContinuePress: function () {
      var oAppState = this.getModel("appState");
      var sMethodKey = String(oAppState.getProperty("/delivery/methodKey") || "CND").toUpperCase();
      if (sMethodKey === "CND" && oAppState.getProperty("/delivery/deliveryAddressUpdatePending") === true) {
        oAppState.setProperty("/deliveryValidationPassed", false);
        var oStep5AddrPending = this.byId("stepDeliveryMethod");
        var oWizardAddrPending = this.byId("salesOrderWizard");
        if (oStep5AddrPending) {
          oStep5AddrPending.setValidated(false);
          if (oWizardAddrPending) {
            oWizardAddrPending.invalidateStep(oStep5AddrPending);
          }
        }
        var sPendingStatus = String(oAppState.getProperty("/delivery/deliveryAddress/status") || "").toUpperCase();
        MessageBox.warning(
          this.getText(sPendingStatus === "NEW" ? "clickAddNewAddressBeforeProceedWarning" : "completeModifiedDeliveryAddressWarning")
        );
        return;
      }
      if (sMethodKey === "CND" && oAppState.getProperty("/delivery/deliveryAddressCapturedViaDialog") !== true) {
        oAppState.setProperty("/deliveryValidationPassed", false);
        var oStep5AddrVal = this.byId("stepDeliveryMethod");
        var oWizardAddrVal = this.byId("salesOrderWizard");
        if (oStep5AddrVal) {
          oStep5AddrVal.setValidated(false);
          if (oWizardAddrVal) {
            oWizardAddrVal.invalidateStep(oStep5AddrVal);
          }
        }
        MessageBox.warning(
          this.getText("validateShipToAddressBeforeProceedWarning")
        );
        return;
      }
      var aCart = oAppState.getProperty("/cart") || [];

      if (!aCart || aCart.length === 0) {
        // Display separate short MessageStrip for empty cart; no MessageBox popup!
        oAppState.setProperty("/deliveryValidationNotices", [
          {
            id: "empty_cart",
            itemKey: "empty",
            type: "Warning",
            text: this.getText("cartEmptyAddProductsNotice")
          }
        ]);
        oAppState.setProperty("/deliveryValidationNotice", "");
        oAppState.setProperty("/deliveryValidationPassed", false);
        var oStep5Empty = this.byId("stepDeliveryMethod");
        var oWizardEmpty = this.byId("salesOrderWizard");
        if (oStep5Empty) {
          oStep5Empty.setValidated(false);
          if (oWizardEmpty) {
            oWizardEmpty.invalidateStep(oStep5Empty);
          }
        }
        return;
      }

      var that = this;
      sap.ui.core.BusyIndicator.show(0);
      oAppState.setProperty("/delivery/oaaReservationCreated", false);
      oAppState.setProperty("/delivery/oaaReservationResponse", null);

      var aPreCheckItems = aCart.filter(function (oItem) {
        return oItem && !oItem.isSubItem && !oItem.isValueAdd &&
          oItem.itemCat !== "NLAG" && oItem.articleStatus !== "NLAG" && oItem.sourcingCode !== "NLAG";
      });
      var aEolNotices = [];

      aPreCheckItems.reduce(function (pPreChain, oPreItem) {
        return pPreChain.then(function () {
          return that._resolveArticleStatusFromArticleListSet(oPreItem).then(function (sArtStatus) {
            var sUpperStatus = String(sArtStatus || oPreItem.status || oPreItem.articleStatus || "").trim().toUpperCase();
            if (sUpperStatus === "D" || sUpperStatus === "E") {
              var sItemName = oPreItem.description || oPreItem.name || that.getText("itemLineFallbackName", [oPreItem.item]);
              var sArticleId = String(oPreItem.articleId || oPreItem.artnumber || oPreItem.id || "").trim() || "-";
              oPreItem.mustRemove = true;
              oPreItem.isBlocking = true;
              oPreItem.canReduce = false;
              oPreItem.isReserved = false;
              oPreItem.isSplit = false;
              oPreItem.sourcingCode = "EOL_" + sUpperStatus;
              oPreItem.sourcingState = "Error";
              oPreItem.sourcingStatusText = that.getText("sourcingEndOfLifeStatus", [sUpperStatus]);
              aEolNotices.push({
                id: "eol_" + oPreItem.item,
                itemKey: oPreItem.item,
                type: "Error",
                text: that.getText("stockNoticeEndOfLifeRemove", [sItemName, sArticleId, sUpperStatus])
              });
            }
          });
        });
      }, Promise.resolve()).then(function () {
        if (aEolNotices.length > 0) {
          sap.ui.core.BusyIndicator.hide();
          oAppState.setProperty("/cart", aCart);
          oAppState.setProperty("/cartCount", aCart.length);
          that._updateSourcingSummaryFromCart(aCart);
          oAppState.setProperty("/deliveryValidationPassed", false);
          oAppState.setProperty("/deliveryValidationNotices", aEolNotices);
          oAppState.setProperty("/deliveryValidationNotice", "");

          var oStep5Eol = that.byId("stepDeliveryMethod");
          var oWizardEol = that.byId("salesOrderWizard");
          if (oStep5Eol) {
            oStep5Eol.setValidated(false);
            if (oWizardEol) {
              oWizardEol.invalidateStep(oStep5Eol);
            }
          }

          var sCombinedEolMsg = aEolNotices.map(function (oNotice) {
            return oNotice && oNotice.text ? oNotice.text : "";
          }).filter(Boolean).join("\n");
          if (sCombinedEolMsg) {
            MessageBox.error(sCombinedEolMsg, {
              title: that.getText("oaaSourcingErrorTitle")
            });
          }
          return;
        }

        var aSourcingRequiredItems = [];
        aPreCheckItems.forEach(function (oPreItem) {
          if (that._isSourcingRequiredForItem(oPreItem)) {
            aSourcingRequiredItems.push(oPreItem);
          } else {
            oPreItem.mustRemove = false;
            oPreItem.canReduce = false;
            oPreItem.isBlocking = false;
            oPreItem.isReserved = false;
            oPreItem.isSplit = false;
            oPreItem.isAssignedBaseDC = false;
            oPreItem.sourcingCode = "NO_SOURCING";
            oPreItem.sourcingState = "None";
            oPreItem.sourcingStatusText = that.getText("sourcingNotRequiredStatus");
            oPreItem.sourcingActionText = that.getText("sourcingNotRequiredAction");
            oPreItem.sourcingTooltip = that.getText("sourcingNotRequiredTooltip");
          }
        });

        if (aSourcingRequiredItems.length === 0) {
          sap.ui.core.BusyIndicator.hide();
          oAppState.setProperty("/cart", aCart);
          oAppState.setProperty("/cartCount", aCart.length);
          that.recalculateTotals();
          that._updateSourcingSummaryFromCart(aCart);
          oAppState.setProperty("/deliveryValidationPassed", true);
          oAppState.setProperty("/deliveryValidationNotices", []);
          oAppState.setProperty("/deliveryValidationNotice", "");

          var oStep5NoSrc = that.byId("stepDeliveryMethod");
          var oWizardNoSrc = that.byId("salesOrderWizard");
          if (oStep5NoSrc) {
            oStep5NoSrc.setValidated(true);
            if (oWizardNoSrc) {
              oWizardNoSrc.validateStep(oStep5NoSrc);
            }
          }

          MessageToast.show(that.getText("sourcingNotRequiredToast"));
          return;
        }

        that._ensureDeliveryAddressCoordinates().then(function () {
        return that._callOaaSourcingWrapper();
      }).then(function (oOaaResponse) {
        oAppState.setProperty("/delivery/oaaLastResponse", oOaaResponse || {});

        var aRespRows = [];
        if (oOaaResponse && oOaaResponse.responseSet) {
          if (Array.isArray(oOaaResponse.responseSet.results)) {
            aRespRows = oOaaResponse.responseSet.results;
          } else if (Array.isArray(oOaaResponse.responseSet)) {
            aRespRows = oOaaResponse.responseSet;
          }
        }
        if (aRespRows.length === 0 && oOaaResponse && (oOaaResponse.Source !== undefined || oOaaResponse.Name !== undefined || oOaaResponse.Quantity !== undefined)) {
          aRespRows = [oOaaResponse];
        }

        var aCurrentCart = oAppState.getProperty("/cart") || [];
        var sExternalId = String(oAppState.getProperty("/delivery/oaaExternalId") || (oOaaResponse && oOaaResponse.ExternalId) || "").trim();
        if (sExternalId) {
          oAppState.setProperty("/delivery/oaaExternalId", sExternalId);
        }
        var aNotices = [];
        var aReserveItemsPayload = [];
        var aPendingBaseDcSplits = [];
        var aSplitInsertions = [];

        var fnQueuePartialSplit = function (oTargetItem, iItemIdx, nReserveQty, nRemainderQty, sResSource, sArticleId, sUnitSap, sAtpDate) {
          aReserveItemsPayload.push({
            ExternalId: sExternalId,
            ItmExternalId: (sExternalId + "-" + String(oTargetItem.item || (iItemIdx + 1) * 10)).slice(0, 40),
            ArticleId: sArticleId,
            Source: sResSource.slice(0, 10),
            UnitSap: sUnitSap,
            AvailabilitySet: [
              {
                AtpDate: sAtpDate,
                Quantity: Number(nReserveQty).toFixed(2)
              }
            ]
          });
          aPendingBaseDcSplits.push({
            oItem: oTargetItem,
            reserveQty: nReserveQty,
            remainderQty: nRemainderQty,
            resSource: sResSource
          });
        };

        var aOaaItems = [];
        aCurrentCart.forEach(function (oItem) {
          if (!oItem || oItem.isSubItem || oItem.isValueAdd) {
            return;
          }
          if (oItem.itemCat === "NLAG" || oItem.articleStatus === "NLAG" || oItem.sourcingCode === "NLAG") {
            oItem.mustRemove = false;
            oItem.canReduce = false;
            oItem.isBlocking = false;
            return;
          }
          if (!that._isSourcingRequiredForItem(oItem)) {
            oItem.mustRemove = false;
            oItem.canReduce = false;
            oItem.isBlocking = false;
            oItem.isReserved = false;
            oItem.isSplit = false;
            oItem.isAssignedBaseDC = false;
            oItem.sourcingCode = "NO_SOURCING";
            oItem.sourcingState = "None";
            oItem.sourcingStatusText = that.getText("sourcingNotRequiredStatus");
            oItem.sourcingActionText = that.getText("sourcingNotRequiredAction");
            oItem.sourcingTooltip = that.getText("sourcingNotRequiredTooltip");
            return;
          }
          aOaaItems.push(oItem);
        });

        var fnMatchResponseForItem = function (oItem, iIdx) {
          var sArt = String(oItem.articleId || oItem.artnumber || oItem.id || "").trim();
          var sNormArt = sArt.replace(/^0+/, "");
          for (var r = 0; r < aRespRows.length; r++) {
            var oRow = aRespRows[r] || {};
            var sRowArt = String(oRow.ArticleId || oRow.articleId || "").trim();
            if (sRowArt && (sRowArt === sArt || (sNormArt && sRowArt.replace(/^0+/, "") === sNormArt))) {
              return oRow;
            }
          }
          if (iIdx < aRespRows.length) {
            return aRespRows[iIdx] || {};
          }
          if (aRespRows.length === 1) {
            return aRespRows[0] || {};
          }
          return {};
        };

        var fnEvaluateItem = function (oItem, iIdx) {
          var oResp = fnMatchResponseForItem(oItem, iIdx);
          var sSource = String(oResp.Source || "").trim();
          var nRespQty = parseFloat(oResp.Quantity);
          if (isNaN(nRespQty)) {
            nRespQty = 0;
          }
          var sName = String(oResp.Name || "").trim().toUpperCase();
          var sAtpDate = that._formatOaaAtpDate(oResp.AtpDate);
          var sItemName = oItem.description || oItem.name || that.getText("itemLineFallbackName", [oItem.item]);
          var sArticleId = String(oItem.articleId || oItem.artnumber || oItem.id || "").trim().slice(0, 40);
          var nOrderQty = Number(oItem.qty || oItem.targetQty || 1);
          if (isNaN(nOrderQty) || nOrderQty <= 0) {
            nOrderQty = 1;
          }
          var sUnitSap = String(oItem.um || oItem.unit || "EA").trim().slice(0, 3);
          oItem.origSite = oItem.origSite || oItem.site;

          // Case 1: F002 (Partial / Reserve evaluation)
          if (sName === "F002") {
            return that._resolveArticleStatusFromArticleListSet(oItem).then(function (sArtStatus) {
              var bIsStatusM = (String(sArtStatus || "").trim().toUpperCase() === "M");
              if (bIsStatusM) {
                var nRemainderQty = +(nOrderQty - nRespQty).toFixed(3);
                if (nRespQty > 0 && nRemainderQty > 0) {
                  // Split the line: queue reservation for nRespQty first, then call Base DC for remainder after reservation succeeds
                  var sResSource = sSource || oItem.site || "";
                  fnQueuePartialSplit(oItem, iIdx, nRespQty, nRemainderQty, sResSource, sArticleId, sUnitSap, sAtpDate);
                  return Promise.resolve();
                } else if (nRespQty > 0) {
                  // Full ordered quantity available under F002 + Status M -> reserve ordered quantity
                  var sResSourceFull = sSource || oItem.site || "";
                  if (sResSourceFull) {
                    oItem.site = sResSourceFull;
                    oItem.delsite = sResSourceFull;
                    oItem.oaaSource = sResSourceFull;
                  }
                  oItem.availableQty = nRespQty;
                  oItem.stock = nRespQty;
                  oItem.isReserved = true;
                  oItem.isSplit = false;
                  oItem.isBlocking = false;
                  oItem.mustRemove = false;
                  oItem.canReduce = false;
                  oItem.sourcingCode = "CND_F002_M";
                  oItem.sourcingState = "Success";
                  oItem.sourcingStatusText = that.getText("sourcingF002ReservedStatus", [sResSourceFull || oItem.site]);

                  aReserveItemsPayload.push({
                    ExternalId: sExternalId,
                    ItmExternalId: (sExternalId + "-" + String(oItem.item || (iIdx + 1) * 10)).slice(0, 40),
                    ArticleId: sArticleId,
                    Source: sResSourceFull.slice(0, 10),
                    UnitSap: sUnitSap,
                    AvailabilitySet: [
                      {
                        AtpDate: sAtpDate,
                        Quantity: Number(nOrderQty).toFixed(2)
                      }
                    ]
                  });
                  return Promise.resolve();
                } else {
                  // F002 with 0 available and Status M -> fallback to Base DC
                  return that._callBaseDcSet(oItem).then(function (sBaseDcValue) {
                    var sResolvedDc = sBaseDcValue || oItem.baseDC || "QL30";
                    oItem.baseDC = sResolvedDc;
                    oItem.site = sResolvedDc;
                    oItem.delsite = sResolvedDc;
                    oItem.oaaSource = sResolvedDc;
                    oItem.isAssignedBaseDC = true;
                    oItem.isReserved = false;
                    oItem.isBlocking = false;
                    oItem.mustRemove = false;
                    oItem.canReduce = false;
                    oItem.sourcingCode = "CND_F001_M";
                    oItem.sourcingState = "Warning";
                    oItem.sourcingStatusText = that.getText("sourcingCndF001MStatus");
                    oItem.routingTarget = that.getText("sourcingBaseDcTarget", [sResolvedDc]);
                  });
                }
              } else {
                // F002 + Not M -> Ask user to reduce quantity to available stock (or remove if 0)
                if (nRespQty > 0) {
                  oItem.canReduce = true;
                  oItem.recommendedQty = nRespQty;
                  oItem.availableQty = nRespQty;
                  oItem.stock = nRespQty;
                  oItem.isBlocking = true;
                  oItem.mustRemove = false;
                  oItem.isSplit = false;
                  oItem.sourcingCode = "CND_F002_NOT_M";
                  oItem.sourcingState = "Warning";
                  aNotices.push({
                    id: "qty_" + oItem.item,
                    itemKey: oItem.item,
                    type: "Warning",
                    text: that.getText("stockNoticeF002ReduceQty", [sItemName, nRespQty])
                  });
                } else {
                  oItem.mustRemove = true;
                  oItem.isBlocking = true;
                  oItem.canReduce = false;
                  oItem.sourcingCode = "CND_F001_NOT_M";
                  oItem.sourcingState = "Error";
                  aNotices.push({
                    id: "remove_" + oItem.item,
                    itemKey: oItem.item,
                    type: "Error",
                    text: that.getText("stockNoticeF001Remove", [sItemName, sArticleId || "-"])
                  });
                }
                return Promise.resolve();
              }
            });
          }

          // Case 2: RequestSet returned Source and Quantity > 0
          if (sSource && nRespQty > 0 && sName !== "F001") {
            var nPartialRemQty = +(nOrderQty - nRespQty).toFixed(3);
            if (nPartialRemQty > 0) {
              // Partial quantity returned (e.g. ordered 10, available 7): check Article Status M -> reserve available qty then call Base DC for remainder
              return that._resolveArticleStatusFromArticleListSet(oItem).then(function (sArtStatus) {
                var bIsStatusM = (String(sArtStatus || "").trim().toUpperCase() === "M");
                if (bIsStatusM) {
                  fnQueuePartialSplit(oItem, iIdx, nRespQty, nPartialRemQty, sSource, sArticleId, sUnitSap, sAtpDate);
                } else {
                  oItem.canReduce = true;
                  oItem.recommendedQty = nRespQty;
                  oItem.availableQty = nRespQty;
                  oItem.stock = nRespQty;
                  oItem.isBlocking = true;
                  oItem.mustRemove = false;
                  oItem.isSplit = false;
                  oItem.sourcingCode = "CND_F002_NOT_M";
                  oItem.sourcingState = "Warning";
                  aNotices.push({
                    id: "qty_" + oItem.item,
                    itemKey: oItem.item,
                    type: "Warning",
                    text: that.getText("stockNoticeF002ReduceQty", [sItemName, nRespQty])
                  });
                }
              });
            }

            oItem.site = sSource;
            oItem.delsite = sSource;
            oItem.oaaSource = sSource;
            oItem.availableQty = nRespQty;
            oItem.stock = nRespQty;
            oItem.mustRemove = false;
            oItem.canReduce = false;
            oItem.isBlocking = false;
            oItem.isSplit = false;
            oItem.isAssignedBaseDC = false;
            oItem.isReserved = true;
            oItem.sourcingCode = "CND_FULL";
            oItem.sourcingState = "Success";
            oItem.sourcingStatusText = that.getText("sourcingFullStockAvailable");
            oItem.routingTarget = that.getText("sourcingOaaSourceTarget", [sSource, oItem.shippingPoint || "SP-01"]);

            aReserveItemsPayload.push({
              ExternalId: sExternalId,
              ItmExternalId: (sExternalId + "-" + String(oItem.item || (iIdx + 1) * 10)).slice(0, 40),
              ArticleId: sArticleId,
              Source: sSource.slice(0, 10),
              UnitSap: sUnitSap,
              AvailabilitySet: [
                {
                  AtpDate: sAtpDate,
                  Quantity: Number(nOrderQty).toFixed(2)
                }
              ]
            });
            return Promise.resolve();
          }

          // Case 3: Source blank & Quantity 0 (or F001) -> Check ArticleListSet status
          if (sName === "F001" || (!sSource && nRespQty <= 0)) {
            return that._resolveArticleStatusFromArticleListSet(oItem).then(function (sArtStatus) {
              var bIsStatusM = (String(sArtStatus || "").trim().toUpperCase() === "M");
              if (bIsStatusM) {
                return that._callBaseDcSet(oItem).then(function (sBaseDcValue) {
                  var sResolvedDc = sBaseDcValue || oItem.baseDC || "QL30";
                  oItem.baseDC = sResolvedDc;
                  oItem.site = sResolvedDc;
                  oItem.delsite = sResolvedDc;
                  oItem.oaaSource = sResolvedDc;
                  oItem.availableQty = 0;
                  oItem.stock = 0;
                  oItem.mustRemove = false;
                  oItem.canReduce = false;
                  oItem.isBlocking = false;
                  oItem.isAssignedBaseDC = true;
                  oItem.isReserved = false;
                  oItem.sourcingCode = "CND_F001_M";
                  oItem.sourcingState = "Warning";
                  oItem.sourcingStatusText = that.getText("sourcingCndF001MStatus");
                  oItem.routingTarget = that.getText("sourcingBaseDcTarget", [sResolvedDc]);
                });
              } else {
                oItem.mustRemove = true;
                oItem.isBlocking = true;
                oItem.canReduce = false;
                oItem.isAssignedBaseDC = false;
                oItem.sourcingCode = "CND_F001_NOT_M";
                oItem.sourcingState = "Error";
                oItem.sourcingStatusText = that.getText("sourcingCndF001NotMStatus");
                oItem.routingTarget = that.getText("sourcingBlockedUnavailableTarget");
                aNotices.push({
                  id: "remove_" + oItem.item,
                  itemKey: oItem.item,
                  type: "Error",
                  text: that.getText("stockNoticeF001Remove", [sItemName, sArticleId || "-"])
                });
                return Promise.resolve();
              }
            });
          }

          return Promise.resolve();
        };

        return aOaaItems.reduce(function (pChain, oItem, iIdx) {
          return pChain.then(function () {
            return fnEvaluateItem(oItem, iIdx);
          });
        }, Promise.resolve()).then(function () {
          var fnCommitCartAndSplits = function () {
            if (aNotices.length === 0 && aSplitInsertions.length > 0) {
              aSplitInsertions.forEach(function (oSplit) {
                var oParent = oSplit.afterItem;
                var nReserveQty = oSplit.reserveQty;
                var sResSource = oSplit.resSource;
                oParent.qty = nReserveQty;
                oParent.targetQty = nReserveQty;
                oParent.itemPrice = +(nReserveQty * Number(oParent.netPrice || 0)).toFixed(2);
                oParent.netValue = oParent.itemPrice;
                if (sResSource) {
                  oParent.site = sResSource;
                  oParent.delsite = sResSource;
                  oParent.oaaSource = sResSource;
                }
                oParent.availableQty = nReserveQty;
                oParent.stock = nReserveQty;
                oParent.isReserved = true;
                oParent.isSplit = false;
                oParent.isBlocking = false;
                oParent.mustRemove = false;
                oParent.canReduce = false;
                oParent.sourcingCode = "CND_F002_M";
                oParent.sourcingState = "Success";
                oParent.sourcingStatusText = that.getText("sourcingF002ReservedStatus", [sResSource || oParent.site]);

                var nPos = aCurrentCart.indexOf(oParent);
                if (nPos >= 0) {
                  aCurrentCart.splice(nPos + 1, 0, oSplit.remainderItem);
                } else {
                  aCurrentCart.push(oSplit.remainderItem);
                }
              });
              that._renumberCartItems(aCurrentCart);
            }

            oAppState.setProperty("/cart", aCurrentCart);
            oAppState.setProperty("/cartCount", aCurrentCart.length);
            that.recalculateTotals();
            that._updateSourcingSummaryFromCart(aCurrentCart);
          };

          if (aNotices.length === 0 && aReserveItemsPayload.length > 0) {
            return that._callOaaReservationWrapper(aReserveItemsPayload).then(function (oResResp) {
              oAppState.setProperty("/delivery/oaaReservationCreated", true);
              oAppState.setProperty("/delivery/oaaReservationResponse", oResResp || {});
              // After reservation succeeds, call Base DC for any remaining split quantities
              return aPendingBaseDcSplits.reduce(function (pBaseChain, oSplitReq) {
                return pBaseChain.then(function () {
                  return that._callBaseDcSet(oSplitReq.oItem).then(function (sBaseDcValue) {
                    var sResolvedDc = sBaseDcValue || oSplitReq.oItem.baseDC || "QL30";
                    var nRemainderQty = oSplitReq.remainderQty;
                    var nRemPrice = +(nRemainderQty * Number(oSplitReq.oItem.netPrice || 0)).toFixed(2);
                    var oRemainderLine = Object.assign({}, oSplitReq.oItem, {
                      item: String(oSplitReq.oItem.item || "") + "B",
                      productNo: (oSplitReq.oItem.productNo || "") + "-REM",
                      qty: nRemainderQty,
                      targetQty: nRemainderQty,
                      itemPrice: nRemPrice,
                      netValue: nRemPrice,
                      availableQty: 0,
                      stock: 0,
                      baseDC: sResolvedDc,
                      site: sResolvedDc,
                      delsite: sResolvedDc,
                      oaaSource: sResolvedDc,
                      shippingPoint: "SP-" + sResolvedDc,
                      sourcingIdentifier: that.getText("sourcingRemainderIdentifier"),
                      sourcingCode: "CND_F001_M",
                      sourcingStatusText: that.getText("sourcingBaseDcRemainderStatus"),
                      sourcingState: "Warning",
                      sourcingActionText: that.getText("sourcingBaseDcSplitAction"),
                      routingTarget: that.getText("sourcingBaseDcTargetPrefix", [sResolvedDc]),
                      isAssignedBaseDC: true,
                      isSplitRemainder: true,
                      isReserved: false,
                      isSplit: false,
                      isBlocking: false,
                      mustRemove: false,
                      canReduce: false
                    });
                    aSplitInsertions.push({
                      afterItem: oSplitReq.oItem,
                      reserveQty: oSplitReq.reserveQty,
                      resSource: oSplitReq.resSource,
                      remainderItem: oRemainderLine
                    });
                  });
                });
              }, Promise.resolve()).then(function () {
                fnCommitCartAndSplits();
                return { notices: aNotices };
              });
            });
          }
          fnCommitCartAndSplits();
          return { notices: aNotices };
        });
      }).then(function (oOutcome) {
        sap.ui.core.BusyIndicator.hide();
        var aNotices = (oOutcome && oOutcome.notices) || [];
        var bHasStockIssues = aNotices.length > 0;

        if (bHasStockIssues) {
          oAppState.setProperty("/deliveryValidationPassed", false);
          oAppState.setProperty("/deliveryValidationNotices", aNotices);
          oAppState.setProperty("/deliveryValidationNotice", "");

          var oStep5Err = that.byId("stepDeliveryMethod");
          var oWizardErr = that.byId("salesOrderWizard");
          if (oStep5Err) {
            oStep5Err.setValidated(false);
            if (oWizardErr) {
              oWizardErr.invalidateStep(oStep5Err);
            }
          }

          var sCombinedNoticeMsg = aNotices.map(function (oNotice) {
            return oNotice && oNotice.text ? oNotice.text : "";
          }).filter(Boolean).join("\n");
          if (sCombinedNoticeMsg) {
            MessageBox.error(sCombinedNoticeMsg, {
              title: that.getText("oaaSourcingErrorTitle")
            });
          }
        } else {
          oAppState.setProperty("/deliveryValidationPassed", true);
          oAppState.setProperty("/deliveryValidationNotices", []);
          oAppState.setProperty("/deliveryValidationNotice", "");

          var oStep5Ok = that.byId("stepDeliveryMethod");
          var oWizardOk = that.byId("salesOrderWizard");
          if (oStep5Ok) {
            oStep5Ok.setValidated(true);
            if (oWizardOk) {
              oWizardOk.validateStep(oStep5Ok);
            }
          }

          MessageToast.show(that.getText("stockValidatedToast"));
        }
      }, function (oError) {
        sap.ui.core.BusyIndicator.hide();
        oAppState.setProperty("/deliveryValidationPassed", false);
        var oStep5Fail = that.byId("stepDeliveryMethod");
        var oWizardFail = that.byId("salesOrderWizard");
        if (oStep5Fail) {
          oStep5Fail.setValidated(false);
          if (oWizardFail) {
            oWizardFail.invalidateStep(oStep5Fail);
          }
        }
        var sErrMsg = that._extractODataErrorMessage(oError, that.getText("oaaSourcingCallFailedError"));
        oAppState.setProperty("/deliveryValidationNotice", sErrMsg);
        oAppState.setProperty("/deliveryValidationNoticeType", "Error");
        MessageBox.error(sErrMsg, {
          title: that.getText("oaaSourcingErrorTitle")
        });
      });
      });
    },

    onDismissSingleDeliveryNotice: function (oEvent) {
      var oSource = oEvent.getSource();
      var oContext = oSource.getBindingContext("appState");
      if (!oContext) return;
      var oNotice = oContext.getObject();
      var oAppState = this.getModel("appState");
      var aNotices = oAppState.getProperty("/deliveryValidationNotices") || [];
      var aUpdated = aNotices.filter(function (n) {
        return n !== oNotice && n.id !== oNotice.id;
      });
      oAppState.setProperty("/deliveryValidationNotices", aUpdated);
    },

    onCloseDeliveryValidationNotice: function () {
      var oAppState = this.getModel("appState");
      if (oAppState) {
        oAppState.setProperty("/deliveryValidationNotice", "");
        oAppState.setProperty("/deliveryValidationNotices", []);
      }
    },

    onProceedToStep6: function () {
      var oWizard = this.byId("salesOrderWizard");
      var oStepDelivery = this.byId("stepDelivery");
      if (oWizard && oStepDelivery) {
        oWizard.goToStep(oStepDelivery, true);
        this._updateDeliveryStepValidation();
      }
    },

    onOpenSourcingReferenceDialog: function () {
      var oView = this.getView();
      if (!this._pSourcingDialog) {
        this._pSourcingDialog = Fragment.load({
          id: oView.getId(),
          name: "sap.ui.salesorder.store.view.fragments.SourcingDecisionTableDialog",
          controller: this
        }).then(function (oDialog) {
          oView.addDependent(oDialog);
          return oDialog;
        });
      }
      this._pSourcingDialog.then(function (oDialog) {
        oDialog.open();
      });
    },

    onCloseSourcingReferenceDialog: function () {
      if (this._pSourcingDialog) {
        this._pSourcingDialog.then(function (oDialog) {
          oDialog.close();
        });
      }
    },

    onLoadAllSourcingDemoCases: function () {
      var oAppState = this.getModel("appState");
      var oWizardModel = this.getView().getModel("wizardModel");

      // 1. Setup valid customer
      var oCustomer = {
        bpNumber: "1000234571",
        name: "Thabo Mokoena",
        firstName: "Thabo",
        lastName: "Mokoena",
        title: "Mr.",
        telephone: "+27 82 555 0192",
        email: "thabo.mokoena@email.co.za",
        type: "Individual",
        dateOfBirth: "1988-05-14",
        gender: "Male",
        idType: "SA ID Number",
        idPassport: "8805145028084",
        language: "English",
        salesOrg: "",
        distChannel: "10",
        division: "00",
        address: {
          street: "12 Rivonia Road",
          city: "Sandton",
          postalCode: "2196",
          region: "Gauteng",
          country: "ZA",
          formatted: "12 Rivonia Road, Sandton, 2196, Gauteng",
          type: "Default / Billing",
          status: "EXISTING",
          statusState: "Success"
        }
      };
      oAppState.setProperty("/customer", oCustomer);
      oAppState.setProperty("/marketing/marketToYou", "YES");
      oAppState.setProperty("/marketing/marketingLanguage", "English");
      oAppState.setProperty("/marketing/marketingCorrespondenceMethod", "EMAIL");
      oAppState.setProperty("/marketing/statementCorrespondenceMethod", "EMAIL");
      oAppState.setProperty("/marketing/registerMoreLoyalty", "Yes");
      oAppState.setProperty("/marketing/creditBureauCheck", "YES");
      oAppState.setProperty("/orderHeader/orderType", "ZOR");
      oAppState.setProperty("/orderHeader/orderTypeName", "Delivery Order");

      var oAddrObj = {
        street: "12 Rivonia Road",
        city: "Sandton",
        postalCode: "2196",
        region: "Gauteng",
        country: "South Africa",
        formatted: "12 Rivonia Road, Sandton, 2196, Gauteng",
        status: "VALIDATED",
        statusState: "Success",
        validated: true
      };
      oAppState.setProperty("/delivery/deliveryAddress", oAddrObj);
      oAppState.setProperty("/delivery/shipToAddress/street", "12 Rivonia Road");
      oAppState.setProperty("/delivery/shipToAddress/city", "Sandton");
      oAppState.setProperty("/delivery/shipToAddress/postalCode", "2196");
      oAppState.setProperty("/delivery/shipToAddress/state", "Gauteng");
      oAppState.setProperty("/delivery/shipToAddress/formatted", "12 Rivonia Road, Sandton, 2196, Gauteng");
      oAppState.setProperty("/review/shippingDetails/address", "12 Rivonia Road, Sandton, 2196, Gauteng");
      oAppState.setProperty("/delivery/methodKey", "CND");
      oAppState.setProperty("/delivery/vsbed", "01");
      oAppState.setProperty("/delivery/methodTitle", this.getText("deliveryMethodCND"));
      oAppState.setProperty("/delivery/methodSubtitle", this.getText("deliveryMethodCNDSubtitle"));

      if (oWizardModel) {
        oWizardModel.setProperty("/customerSelected", true);
        oWizardModel.setProperty("/addressValidated", true);
      }

      // 2. Preload products covering ALL decision table rows
      var aDemoProducts = [
        {
          articleId: "ART-CND-01",
          name: "Samsung 65\" QLED 4K Smart TV",
          sourcingIdentifier: "[M · Full Stock]",
          sourcingCode: "CND_FULL",
          articleStatus: "M",
          site: "M001",
          price: 14999.00,
          qty: 1,
          availableQty: 25,
          stock: 25,
          itemCat: "TAN",
          baseDC: "QL30",
          oaaSource: "DC M001 (Centurion DC)",
          shippingPoint: "SP-01",
          sourcingRuleDescription: "Reserve requested quantity at OAA source."
        },
        {
          articleId: "ART-CND-02",
          name: "Bosch Series 6 Front Loader 9kg",
          sourcingIdentifier: "[M · F001 No Stock → Base DC QL30]",
          sourcingCode: "CND_F001_M",
          articleStatus: "M",
          site: "M001",
          price: 8999.00,
          qty: 1,
          availableQty: 0,
          stock: 0,
          itemCat: "TAN",
          baseDC: "QL30",
          oaaSource: "Customer Base DC (QL30)",
          shippingPoint: "SP-QL30",
          sourcingRuleDescription: "Do not reserve line. Assign to Base DC QL30 and allow order to proceed."
        },
        {
          articleId: "ART-CND-03",
          name: "Smeg 50s Retro 2-Slice Toaster",
          sourcingIdentifier: "[Not M · F001 No Stock → Blocked]",
          sourcingCode: "CND_F001_NOT_M",
          articleStatus: "Not M",
          site: "M001",
          price: 2499.00,
          qty: 1,
          availableQty: 0,
          stock: 0,
          itemCat: "TAN",
          baseDC: "-",
          oaaSource: "None",
          shippingPoint: "-",
          sourcingRuleDescription: "Require user to remove it, then run sourcing again."
        },
        {
          articleId: "ART-CND-04",
          name: "LG 635L Side-by-Side Inverter Refrigerator",
          sourcingIdentifier: "[M · F002 Partial Stock → Split Base DC]",
          sourcingCode: "CND_F002_M",
          articleStatus: "M",
          site: "M001",
          price: 19999.00,
          qty: 3,
          availableQty: 2,
          stock: 2,
          itemCat: "TAN",
          baseDC: "QL30",
          oaaSource: "DC M001 (Centurion DC)",
          shippingPoint: "SP-01",
          sourcingRuleDescription: "Reserve available (2 EA), route remainder (1 EA) to Base DC QL30 as additional line."
        },
        {
          articleId: "ART-CND-05",
          name: "Philips Hue Gradient Ambience Lightstrip",
          sourcingIdentifier: "[Not M · F002 Partial Stock → Must Remove]",
          sourcingCode: "CND_F002_NOT_M",
          articleStatus: "Not M",
          site: "M001",
          price: 1899.00,
          qty: 3,
          availableQty: 1,
          stock: 1,
          itemCat: "TAN",
          baseDC: "-",
          oaaSource: "DC M001",
          shippingPoint: "SP-01",
          sourcingRuleDescription: "V3.3 Rule: Remove line item from cart, then run sourcing again."
        },
        {
          articleId: "ART-CNC-06",
          name: "DeLonghi Magnifica S Coffee Maker",
          sourcingIdentifier: "[Eligible · CNC Full Stock]",
          sourcingCode: "CNC_FULL",
          articleStatus: "M",
          site: "S101",
          price: 7499.00,
          qty: 1,
          availableQty: 12,
          stock: 12,
          itemCat: "TAN",
          baseDC: "QL30",
          oaaSource: "Store S101 (Centurion)",
          shippingPoint: "Store Pickup",
          sourcingRuleDescription: "Show stores with full quantity available. Reserve stock there."
        },
        {
          articleId: "ART-CNC-07",
          name: "Weber Master-Touch 57cm Charcoal Braai",
          sourcingIdentifier: "[CNC · F002 Partial Stock → Prompt Reduce Qty]",
          sourcingCode: "CNC_PARTIAL",
          articleStatus: "M",
          site: "S101",
          price: 4299.00,
          qty: 3,
          availableQty: 1,
          stock: 1,
          itemCat: "TAN",
          baseDC: "QL30",
          oaaSource: "Store S101",
          shippingPoint: "Store Pickup",
          sourcingRuleDescription: "Ask user to reduce quantity to available amount (1 EA); reserve that quantity."
        },
        {
          articleId: "ART-CNP-08",
          name: "JBL PartyBox Stage 320 Bluetooth Speaker",
          sourcingIdentifier: "[Eligible · CNP Full Stock]",
          sourcingCode: "CNP_FULL",
          articleStatus: "M",
          site: "P001",
          price: 6999.00,
          qty: 1,
          availableQty: 16,
          stock: 16,
          itemCat: "TAN",
          baseDC: "QL30",
          oaaSource: "BOPIS Hub (Centurion Mall)",
          shippingPoint: "Hub Pickup",
          sourcingRuleDescription: "Show pickup points with stock available. Reserve stock there."
        },
        {
          articleId: "ART-CNP-09",
          name: "Sony WH-1000XM5 Wireless ANC Headphones",
          sourcingIdentifier: "[CNP · F002 Partial Stock → Prompt Reduce Qty]",
          sourcingCode: "CNP_PARTIAL",
          articleStatus: "Not M",
          site: "P001",
          price: 5999.00,
          qty: 2,
          availableQty: 1,
          stock: 1,
          itemCat: "TAN",
          baseDC: "-",
          oaaSource: "BOPIS Hub (Centurion Mall)",
          shippingPoint: "Hub Pickup",
          sourcingRuleDescription: "Ask user to reduce quantity (to 1 EA); reserve available amount."
        },
        {
          articleId: "ART-ERR-10",
          name: "Makita 18V Cordless Rotary Hammer Drill",
          sourcingIdentifier: "[CNC/CNP · No Eligible Location → Must Remove]",
          sourcingCode: "NO_LOCATION",
          articleStatus: "M",
          site: "S101",
          price: 3299.00,
          qty: 1,
          availableQty: 0,
          stock: 0,
          itemCat: "TAN",
          baseDC: "QL30",
          oaaSource: "None returned",
          shippingPoint: "None",
          sourcingRuleDescription: "Identify item causing sourcing issue. User removes it, then app calls wrapper again."
        },
        {
          articleId: "ART-NLAG-11",
          name: "White Glove Appliance Installation & Tech Support",
          sourcingIdentifier: "[NLAG · Excluded from OAA]",
          sourcingCode: "NLAG",
          articleStatus: "NLAG",
          site: "M001",
          price: 650.00,
          qty: 1,
          availableQty: 999,
          stock: 999,
          itemCat: "NLAG",
          baseDC: "-",
          oaaSource: "Direct Fulfillment",
          shippingPoint: "None",
          sourcingRuleDescription: "Exclude NLAG items from OAA request. Directly confirmed without stock reservation."
        }
      ];

      var aCart = aDemoProducts.map(function (prod, idx) {
        var nItemNo = (idx + 1) * 10;
        return {
          item: String(nItemNo),
          articleId: prod.articleId,
          targetQty: prod.qty,
          qty: prod.qty,
          um: "EA",
          description: prod.name,
          name: prod.name,
          productNo: "PRD-" + prod.articleId,
          valueAdds: "-",
          pricePerUnit: prod.price,
          netPrice: prod.price,
          itemPrice: +(prod.qty * prod.price).toFixed(2),
          netValue: +(prod.qty * prod.price).toFixed(2),
          salesPersonId: "",
          site: prod.site,
          itemCat: prod.itemCat,
          itemCategories: prod.itemCat ? [{ pstyv: prod.itemCat, text: prod.itemCat }] : [],
          extendedGuarantee: "-",
          rejReason: "",
          rejReasons: [],
          discountPct: 0,
          hasCondition: false,
          conditionText: "",
          isSubItem: false,
          articleStatus: prod.articleStatus,
          sourcingIdentifier: prod.sourcingIdentifier,
          sourcingCode: prod.sourcingCode,
          availableQty: prod.availableQty,
          stock: prod.stock,
          baseDC: prod.baseDC,
          oaaSource: prod.oaaSource,
          shippingPoint: prod.shippingPoint,
          sourcingRuleDescription: prod.sourcingRuleDescription
        };
      });

      oAppState.setProperty("/cart", aCart);
      oAppState.setProperty("/cartCount", aCart.length);
      this.recalculateTotals();

      // Validate steps
      var oStepCustomer = this.byId("stepCustomer");
      var oStepConsent = this.byId("stepConsent");
      var oStepProducts = this.byId("stepProducts");
      var oStepDeliveryMethod = this.byId("stepDeliveryMethod");
      var oWizard = this.byId("salesOrderWizard");

      if (oStepCustomer) oStepCustomer.setValidated(true);
      if (oStepConsent) oStepConsent.setValidated(true);
      if (oStepProducts) oStepProducts.setValidated(true);

      if (oWizard) {
        if (oStepCustomer) oWizard.validateStep(oStepCustomer);
        if (oStepConsent) oWizard.validateStep(oStepConsent);
        if (oStepProducts) oWizard.validateStep(oStepProducts);
        if (oStepDeliveryMethod) {
          oWizard.goToStep(oStepDeliveryMethod, true);
        }
      }

      this.updateCartSourcingEvaluation();
      MessageToast.show(this.getText("loadedAllSourcingDemoToast"));
    },

    onSelectDeliveryMethodToCustomer: function () {
      this.onSelectDeliveryCND();
    },

    onSelectInStoreCollection: function () {
      this.onSelectClickAndCollectCNC();
    },

    onSelectWarehousePickup: function () {
      this.onSelectBopisCNP();
    },

    // ========================================================
    // STEP 6: REVIEW SHIPPING
    // ========================================================

    _applyDefaultCustomerPayee: function () {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return;
      }
      var oCustomer = oAppState.getProperty("/customer") || {};
      var sBp = String(oCustomer.selectedBpNumber || oCustomer.bpNumber || oCustomer.BpId || "").trim();
      var sName = String(oCustomer.selectedCustomerName || oCustomer.name || oCustomer.CustomerName || "").trim();
      if (!sName) {
        if (oCustomer.type === "Company") {
          sName = String(oCustomer.companyName || "").trim();
        } else {
          sName = (String(oCustomer.firstName || "").trim() + " " + String(oCustomer.lastName || "").trim()).trim();
        }
      }
      var sDisplayText = (sBp && sName) ? (sBp + " - " + sName) : (sBp || sName);

      oAppState.setProperty("/delivery/payeeOptions", sDisplayText ? [{
        Partnernumber: sBp,
        Partnername: sName,
        displayText: sDisplayText
      }] : []);
      oAppState.setProperty("/delivery/payee", sBp);
      oAppState.setProperty("/delivery/payeeText", sDisplayText);
      oAppState.setProperty("/delivery/payeeEditable", false);
      oAppState.setProperty("/review/shippingDetails/payee", sDisplayText);
    },

    _loadPayeeSetByDocType: function (sOverrideDocType) {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return;
      }
      var sDocType = String(sOverrideDocType !== undefined ? sOverrideDocType : (oAppState.getProperty("/orderHeader/orderType") || "")).trim();
      if (!sDocType) {
        this._applyDefaultCustomerPayee();
        return;
      }

      var oODataModel = this._getSalesOrderManageODataModel();
      if (!oODataModel) {
        this._applyDefaultCustomerPayee();
        return;
      }

      oODataModel.read("/PayeeSet", {
        filters: [new Filter("Salesordertype", FilterOperator.EQ, sDocType)],
        success: function (oData) {
          var sCurrentDocType = String(oAppState.getProperty("/orderHeader/orderType") || "").trim();
          if (sCurrentDocType !== sDocType) {
            return;
          }
          var aResults = (oData && oData.results) || [];
          if (!aResults.length) {
            this._applyDefaultCustomerPayee();
            return;
          }

          var aMapped = aResults.map(function (oItem) {
            var sNum = String(oItem.Partnernumber || "").trim();
            var sName = String(oItem.Partnername || "").trim();
            return {
              Partnernumber: sNum,
              Partnername: sName,
              Salesordertype: String(oItem.Salesordertype || sDocType).trim(),
              displayText: (sNum && sName) ? (sNum + " - " + sName) : (sNum || sName)
            };
          });

          var sCurrentPayee = String(oAppState.getProperty("/delivery/payee") || "").trim();
          var oSelected = null;
          for (var i = 0; i < aMapped.length; i++) {
            if (aMapped[i].Partnernumber === sCurrentPayee) {
              oSelected = aMapped[i];
              break;
            }
          }
          if (!oSelected) {
            oSelected = aMapped[0];
          }

          oAppState.setProperty("/delivery/payeeOptions", aMapped);
          oAppState.setProperty("/delivery/payeeEditable", true);
          oAppState.setProperty("/delivery/payee", oSelected.Partnernumber);
          oAppState.setProperty("/delivery/payeeText", oSelected.displayText);
          oAppState.setProperty("/review/shippingDetails/payee", oSelected.displayText);
        }.bind(this),
        error: function () {
          this._applyDefaultCustomerPayee();
        }.bind(this)
      });
    },

    onPayeeSelectChange: function (oEvent) {
      var oItem = oEvent.getParameter("selectedItem");
      if (oItem) {
        var sKey = oItem.getKey();
        var sText = oItem.getText();
        var oAppState = this.getModel("appState");
        oAppState.setProperty("/delivery/payee", sKey);
        oAppState.setProperty("/delivery/payeeText", sText);
        oAppState.setProperty("/review/shippingDetails/payee", sText);
      }
    },

    _extractPartnerAddressFields: function (oRecord) {
      if (!oRecord) {
        return {
          street: "",
          city: "",
          state: "",
          postalCode: "",
          country: "",
          phone: ""
        };
      }
      var sCountryName = String(
        oRecord.landx || oRecord.Landx || oRecord.LANDX ||
        oRecord.country || oRecord.Country || oRecord.ShipToCountryName || ""
      ).trim();
      var sCountryCode = String(
        oRecord.vkorg || oRecord.VKORG || oRecord.Vkorg ||
        oRecord.land1 || oRecord.LAND1 || oRecord.Land1 || oRecord.ShipToCountryCode || ""
      ).trim();
      var sCountryDisplay = "";
      if (sCountryName && sCountryCode) {
        if (sCountryName === sCountryCode || sCountryName.indexOf("(" + sCountryCode + ")") !== -1) {
          sCountryDisplay = sCountryName;
        } else {
          sCountryDisplay = sCountryName + " (" + sCountryCode + ")";
        }
      } else {
        sCountryDisplay = sCountryName || sCountryCode;
      }

      var sRawStrSuppl2 = String(oRecord.StrSuppl2 || oRecord.strSuppl2 || oRecord.str_suppl2 || oRecord.STR_SUPPL2 || "").trim();
      var sParsedLat = "";
      var sParsedLng = "";
      var oCoordMatch = sRawStrSuppl2.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
      if (oCoordMatch) {
        sParsedLat = oCoordMatch[1];
        sParsedLng = oCoordMatch[2];
      }
      var sLat = String(
        oRecord.latitude || oRecord.Latitude || oRecord.lat || oRecord.Lat || oRecord.delLatitude || oRecord.homeLatitude || sParsedLat || ""
      ).trim();
      var sLng = String(
        oRecord.longitude || oRecord.Longitude || oRecord.lng || oRecord.Lng || oRecord.delLongitude || oRecord.homeLongitude || sParsedLng || ""
      ).trim();

      return {
        street: String(
          oRecord.stras || oRecord.STRAS || oRecord.Stras || oRecord.street || oRecord.Street || oRecord.address || oRecord.Address ||
          oRecord.ShipToAddress1 || oRecord.address1 || oRecord.houseNoStreet || ""
        ).trim(),
        city: String(
          oRecord.ort01 || oRecord.ORT01 || oRecord.Ort01 || oRecord.city || oRecord.City || oRecord.city1 || oRecord.ShipToCity || ""
        ).trim(),
        state: String(
          oRecord.bezei || oRecord.Bezei || oRecord.BEZEI ||
          oRecord.regio || oRecord.REGIO || oRecord.Regio || oRecord.state || oRecord.State || oRecord.region || oRecord.Region ||
          oRecord.province || oRecord.Province || oRecord.ShipToRegionName || oRecord.ShipToRegionCode || ""
        ).trim(),
        postalCode: String(
          oRecord.PSTLZ || oRecord.pstlz || oRecord.Pstlz || oRecord.postalCode || oRecord.PostalCode || oRecord.postalcode ||
          oRecord.postCode || oRecord.ShipToPostalCode || ""
        ).trim(),
        country: sCountryDisplay,
        phone: String(
          oRecord.TELF1 || oRecord.telf1 || oRecord.Telf1 || oRecord.phone || oRecord.Phone || oRecord.Telephone ||
          oRecord.telephone || oRecord.cellno || oRecord.ShipToTelephone || ""
        ).trim(),
        latitude: sLat,
        longitude: sLng
      };
    },

    _resolveDeliveryAddressCoordinates: function (oAddrObj) {
      var oAppState = this.getModel("appState");
      if (!oAppState || !oAddrObj) {
        return Promise.resolve({ latitude: "", longitude: "" });
      }
      var sExistingLat = String(oAddrObj.latitude || "").trim();
      var sExistingLng = String(oAddrObj.longitude || "").trim();
      if (sExistingLat && sExistingLng) {
        return Promise.resolve({ latitude: sExistingLat, longitude: sExistingLng });
      }
      var sTargetFormatted = String(oAddrObj.formatted || "").trim();
      this._nGeoReqSeq = (this._nGeoReqSeq || 0) + 1;
      var nReqSeq = this._nGeoReqSeq;
      var that = this;
      return this._geocodeAddressCoordinates(oAddrObj).then(function (oCoords) {
        var sLat = String((oCoords && oCoords.latitude) || "").trim();
        var sLng = String((oCoords && oCoords.longitude) || "").trim();
        var oCurrAddr = oAppState.getProperty("/delivery/deliveryAddress") || {};
        var sCurrFormatted = String(oCurrAddr.formatted || "").trim();
        if (nReqSeq === that._nGeoReqSeq && (!sTargetFormatted || !sCurrFormatted || sCurrFormatted === sTargetFormatted) && sLat && sLng) {
          oAppState.setProperty("/delivery/deliveryAddress/latitude", sLat);
          oAppState.setProperty("/delivery/deliveryAddress/longitude", sLng);
          oAppState.setProperty("/delivery/deliveryAddress/validated", true);
          oAppState.setProperty("/delivery/address/latitude", sLat);
          oAppState.setProperty("/delivery/address/longitude", sLng);
          oAppState.setProperty("/delivery/address/validated", true);
          oAppState.setProperty("/delivery/shipToAddress/latitude", sLat);
          oAppState.setProperty("/delivery/shipToAddress/longitude", sLng);
        }
        return { latitude: sLat, longitude: sLng };
      });
    },

    _ensureDeliveryAddressCoordinates: function () {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return Promise.resolve({ latitude: "", longitude: "" });
      }
      var oDelAddr = oAppState.getProperty("/delivery/deliveryAddress") || oAppState.getProperty("/delivery/address") || {};
      var sLat = String(oDelAddr.latitude || oAppState.getProperty("/delivery/shipToAddress/latitude") || "").trim();
      var sLng = String(oDelAddr.longitude || oAppState.getProperty("/delivery/shipToAddress/longitude") || "").trim();
      if (sLat && sLng) {
        return Promise.resolve({ latitude: sLat, longitude: sLng });
      }
      return this._resolveDeliveryAddressCoordinates(oDelAddr);
    },

    _applySelectedShipToRecord: function (oRecord, bSyncDeliveryAddress) {
      var oAppState = this.getModel("appState");
      if (!oAppState || !oRecord) {
        return;
      }
      var sKey = String(oRecord.kunnr || "").trim();
      var sText = String(oRecord.name1 || sKey).trim();
      var sDisplayName = (sKey && sText && sText.indexOf(sKey) !== 0) ? (sKey + " - " + sText) : (sText || sKey);
      var oAddr = this._extractPartnerAddressFields(oRecord);

      oAppState.setProperty("/delivery/shipTo", sKey);
      oAppState.setProperty("/delivery/shipToName", sDisplayName);
      oAppState.setProperty("/review/shippingDetails/shipTo", sDisplayName);
      oAppState.setProperty("/delivery/shipToAddress", oAddr);
      oAppState.setProperty("/review/shippingDetails/phoneNumber", oAddr.phone || "");

      if (bSyncDeliveryAddress) {
        var sFormatted = [oAddr.street, oAddr.city, oAddr.state, oAddr.postalCode].filter(Boolean).join(", ");
        var sCountryRaw = String(
          oRecord.land1 || oRecord.LAND1 || oRecord.Land1 || oRecord.ShipToCountryCode ||
          oRecord.landx || oRecord.Landx || oRecord.LANDX || oAddr.country || "ZA"
        ).trim();
        var oDelAddrObj = {
          street: oAddr.street || "",
          streetNumber: "",
          streetName: oAddr.street || "",
          suburb: "",
          city: oAddr.city || "",
          postalCode: oAddr.postalCode || "",
          region: oAddr.state || "",
          province: oAddr.state || "",
          country: sCountryRaw || this.getText("defaultCountrySouthAfrica"),
          formatted: sFormatted,
          latitude: oAddr.latitude || "",
          longitude: oAddr.longitude || "",
          status: "EXISTING",
          statusState: "Success",
          deliveryPartner: sKey || null,
          validated: false
        };
        oAppState.setProperty("/delivery/deliveryAddress", oDelAddrObj);
        oAppState.setProperty("/delivery/address", oDelAddrObj);
        oAppState.setProperty("/delivery/deliveryPartner", sKey || null);
        oAppState.setProperty("/review/shippingDetails/address", sFormatted);
        oAppState.setProperty("/orderHeader/shipToParty", sDisplayName);

        if (sFormatted && (!oDelAddrObj.latitude || !oDelAddrObj.longitude)) {
          this._resolveDeliveryAddressCoordinates(oDelAddrObj);
        }
      }
    },

    _applySelectedBillToRecord: function (oRecord) {
      var oAppState = this.getModel("appState");
      if (!oAppState || !oRecord) {
        return;
      }
      var sKey = String(oRecord.kunnr || "").trim();
      var sText = String(oRecord.name1 || sKey).trim();
      var sDisplayName = (sKey && sText && sText.indexOf(sKey) !== 0) ? (sKey + " - " + sText) : (sText || sKey);
      var oAddr = this._extractPartnerAddressFields(oRecord);

      oAppState.setProperty("/delivery/billTo", sKey);
      oAppState.setProperty("/delivery/billToName", sDisplayName);
      oAppState.setProperty("/delivery/billToAddress", oAddr);
      oAppState.setProperty("/review/billingDetails", {
        billTo: sDisplayName,
        address: oAddr.street,
        city: oAddr.city,
        state: oAddr.state,
        postalCode: oAddr.postalCode,
        country: oAddr.country,
        phoneNumber: oAddr.phone
      });
    },

    _loadShipToSetByFunction: function (sFunction, sOverrideKunnr) {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return;
      }
      var oCustomer = oAppState.getProperty("/customer") || {};
      var sAddrCreatedCustNoForFilter = String(oAppState.getProperty("/delivery/addressCreatedCustomerNo") || "").trim();
      var bUseDelAddrCreatedKunnr = !!sAddrCreatedCustNoForFilter &&
        oAppState.getProperty("/delivery/deliveryAddressUpdated") === true &&
        String(oAppState.getProperty("/delivery/methodKey") || "CND").toUpperCase() === "CND";
      var sSelectedCustKunnr = String(oCustomer.selectedBpNumber || oCustomer.bpNumber || oCustomer.BpId || "").trim();
      var sFunc = String(sFunction || "SH").trim().toUpperCase();
      var bIsBillTo = (sFunc === "BP");
      var sKunnr = sOverrideKunnr !== undefined
        ? String(sOverrideKunnr || "").trim()
        : (bIsBillTo
            ? sSelectedCustKunnr
            : (bUseDelAddrCreatedKunnr
                ? sAddrCreatedCustNoForFilter
                : (oCustomer.addressUpdated === true
                    ? String(oCustomer.bpNumber || oCustomer.BpId || "").trim()
                    : sSelectedCustKunnr)));

      var oODataModel = this._getSalesOrderManageODataModel();
      if (!oODataModel) {
        return;
      }

      var fnQuote = function (sVal) {
        return "'" + String(sVal).replace(/'/g, "''") + "'";
      };
      var aFilterExprs = [];
      if (sKunnr) {
        aFilterExprs.push("kunnr eq " + fnQuote(sKunnr));
      }
      if (sFunc) {
        aFilterExprs.push("parvw eq " + fnQuote(sFunc));
      }

      var that = this;
      var sEntitySetPath = bIsBillTo ? "/billtoSet" : "/shiptoSet";

      oODataModel.read(sEntitySetPath, {
        urlParameters: aFilterExprs.length > 0 ? { "$filter": aFilterExprs.join(" and ") } : undefined,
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

          if (bIsBillTo) {
            oAppState.setProperty("/delivery/billToOptions", aMapped);
            var sCurrBill = String(oAppState.getProperty("/delivery/billTo") || "").trim();
            var oChosenBill = aMapped.find(function (r) { return r.kunnr === sCurrBill; }) || aMapped[0] || null;
            if (oChosenBill) {
              that._applySelectedBillToRecord(oChosenBill);
            } else {
              oAppState.setProperty("/delivery/billTo", "");
              oAppState.setProperty("/delivery/billToName", "");
              oAppState.setProperty("/delivery/billToAddress", {
                street: "", city: "", state: "", postalCode: "", country: "", phone: ""
              });
              oAppState.setProperty("/review/billingDetails", {
                billTo: "", address: "", city: "", state: "", postalCode: "", country: "", phoneNumber: ""
              });
            }
          } else {
            var sAddrCreatedCustNo = String(oAppState.getProperty("/delivery/addressCreatedCustomerNo") || "").trim();
            var bHasCreatedAddrCust = !!sAddrCreatedCustNo && (
              (oAppState.getProperty("/delivery/deliveryAddressUpdated") === true &&
               String(oAppState.getProperty("/delivery/methodKey") || "CND").toUpperCase() === "CND") ||
              oCustomer.addressUpdated === true
            );
            var bUserSelectedShipTo = oAppState.getProperty("/delivery/userSelectedShipTo") === true;

            if (bHasCreatedAddrCust && !aMapped.some(function (r) { return r.kunnr === sAddrCreatedCustNo; })) {
              var oDelAddrSrc = oAppState.getProperty("/delivery/deliveryAddress") || oCustomer.address || {};
              var sCustNameForOpt = String(
                (oAppState.getProperty("/delivery/deliveryAddressUpdated") === true ? oAppState.getProperty("/delivery/deliveryAddressCustomerName") : "") ||
                oCustomer.name ||
                oCustomer.CustomerName ||
                sAddrCreatedCustNo
              ).trim();
              var sCustDisplayForOpt = (sAddrCreatedCustNo && sCustNameForOpt && sCustNameForOpt.indexOf(sAddrCreatedCustNo) !== 0)
                ? (sAddrCreatedCustNo + " - " + sCustNameForOpt)
                : (sCustNameForOpt || sAddrCreatedCustNo);
              aMapped.unshift({
                kunnr: sAddrCreatedCustNo,
                name1: sCustNameForOpt,
                displayText: sCustDisplayForOpt,
                stras: oDelAddrSrc.street || [oDelAddrSrc.streetNumber, oDelAddrSrc.streetName].filter(Boolean).join(" ") || "",
                ort01: oDelAddrSrc.city || "",
                bezei: oDelAddrSrc.region || oDelAddrSrc.province || "",
                regio: oDelAddrSrc.region || oDelAddrSrc.province || "",
                PSTLZ: oDelAddrSrc.postalCode || "",
                landx: oDelAddrSrc.country || "ZA",
                vkorg: (oDelAddrSrc.country && String(oDelAddrSrc.country).trim().length <= 3) ? String(oDelAddrSrc.country).trim().toUpperCase() : "ZA",
                land1: oDelAddrSrc.country || "ZA",
                TELF1: oCustomer.telephone || oCustomer.cellno || ""
              });
            }

            oAppState.setProperty("/delivery/shipToOptions", aMapped);
            var sCurrShip = (!bUserSelectedShipTo && bHasCreatedAddrCust)
              ? sAddrCreatedCustNo
              : String(oAppState.getProperty("/delivery/shipTo") || "").trim();
            var oChosenShip = aMapped.find(function (r) { return r.kunnr === sCurrShip; }) || aMapped[0] || null;
            if (oChosenShip) {
              var bHasCapturedOrModifiedAddr = (oAppState.getProperty("/delivery/deliveryAddressCapturedViaDialog") === true) ||
                (oAppState.getProperty("/delivery/deliveryAddressUpdated") === true) ||
                (oAppState.getProperty("/delivery/deliveryAddressUpdatePending") === true);
              var bShouldSyncAddr = !bHasCapturedOrModifiedAddr || !oAppState.getProperty("/delivery/deliveryAddress/formatted");
              that._applySelectedShipToRecord(oChosenShip, bShouldSyncAddr);
            } else {
              oAppState.setProperty("/delivery/shipTo", "");
              oAppState.setProperty("/delivery/shipToName", "");
              oAppState.setProperty("/delivery/shipToAddress", {
                street: "", city: "", state: "", postalCode: "", country: "", phone: ""
              });
              oAppState.setProperty("/review/shippingDetails/shipTo", "");
              oAppState.setProperty("/review/shippingDetails/phoneNumber", "");
            }
          }
        },
        error: function (oError) {
          that._showBackendError(oError, that.getText(bIsBillTo ? "billToLoadErrorTitle" : "shipToLoadErrorTitle"));
        }
      });
    },

    _loadPartnerDropdowns: function () {
      this._loadShipToSetByFunction("SH");
      this._loadShipToSetByFunction("BP");
    },

    onStep5ShipToSelectChange: function (oEvent) {
      var oItem = oEvent && oEvent.getParameter("selectedItem");
      if (!oItem) {
        return;
      }
      var oShipToCtx = (oItem.getBindingContext && oItem.getBindingContext("appState")) ||
                       (oItem.getBindingContext && oItem.getBindingContext("ZSD_SALESORDER_MANAGE_SRV"));
      var oShipToData = oShipToCtx ? oShipToCtx.getObject() : {
        kunnr: oItem.getKey(),
        name1: oItem.getText()
      };
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return;
      }
      oAppState.setProperty("/delivery/userSelectedShipTo", true);
      oAppState.setProperty("/delivery/shipToLocked", true);
      oAppState.setProperty("/delivery/deliveryAddressUpdated", false);
      oAppState.setProperty("/delivery/deliveryAddressCapturedViaDialog", false);
      oAppState.setProperty("/delivery/addressCreatedCustomerNo", "");
      oAppState.setProperty("/delivery/deliveryAddressUpdatePending", false);
      oAppState.setProperty("/delivery/deliveryAddressUpdateError", "");
      oAppState.setProperty("/delivery/deliveryAddressCustomerTitle", "");
      oAppState.setProperty("/delivery/deliveryAddressCustomerName", "");
      oAppState.setProperty("/deliveryValidationPassed", false);
      var oStep5ShipChange = this.byId("stepDeliveryMethod");
      var oWizardShipChange = this.byId("salesOrderWizard");
      if (oStep5ShipChange) {
        oStep5ShipChange.setValidated(false);
        if (oWizardShipChange) {
          oWizardShipChange.invalidateStep(oStep5ShipChange);
        }
      }
      this._clearAddressNameTitleValueStates("selectUpdateDelAddrTitle", "inputUpdateDelAddrName");
      this._applySelectedShipToRecord(oShipToData, true);
      this.updateCartSourcingEvaluation();
      this._updatePendingActionText();
      MessageToast.show(this.getText("shipToUpdatedToast", [oAppState.getProperty("/delivery/shipToName") || oItem.getText()]));
    },

    onShipToSelectChange: function (oEvent) {
      var oItem = oEvent.getParameter("selectedItem");
      if (!oItem) {
        return;
      }
      var oShipToCtx = (oItem.getBindingContext && oItem.getBindingContext("appState")) ||
                       (oItem.getBindingContext && oItem.getBindingContext("ZSD_SALESORDER_MANAGE_SRV"));
      var oShipToData = oShipToCtx ? oShipToCtx.getObject() : {
        kunnr: oItem.getKey(),
        name1: oItem.getText()
      };
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/delivery/userSelectedShipTo", true);
      this._applySelectedShipToRecord(oShipToData, true);
      MessageToast.show(this.getText("shipToUpdatedToast", [oAppState.getProperty("/delivery/shipToName") || oItem.getText()]));
    },

    onBillToSelectChange: function (oEvent) {
      var oItem = oEvent.getParameter("selectedItem");
      if (!oItem) {
        return;
      }
      var oBillToCtx = (oItem.getBindingContext && oItem.getBindingContext("appState")) ||
                       (oItem.getBindingContext && oItem.getBindingContext("ZSD_SALESORDER_MANAGE_SRV"));
      var oBillToData = oBillToCtx ? oBillToCtx.getObject() : {
        kunnr: oItem.getKey(),
        name1: oItem.getText()
      };
      this._applySelectedBillToRecord(oBillToData);
      var oAppState = this.getModel("appState");
      MessageToast.show(this.getText("billToUpdatedToast", [oAppState.getProperty("/delivery/billToName") || oItem.getText()]));
    },

    _updateDeliveryStepValidation: function () {
      var oAppState = this.getModel("appState");
      if (!oAppState) {
        return false;
      }
      var sPoNumber = String(oAppState.getProperty("/delivery/poNumber") || "").trim();
      var bValid = !!sPoNumber;

      var oStepDelivery = this.byId("stepDelivery");
      var oWizard = this.byId("salesOrderWizard");
      if (oStepDelivery) {
        oStepDelivery.setValidated(bValid);
        if (oWizard) {
          if (bValid) {
            oWizard.validateStep(oStepDelivery);
          } else {
            oWizard.invalidateStep(oStepDelivery);
          }
        }
      }
      return bValid;
    },

    onPoNumberLiveChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var sVal = oEvent.getParameter("value");
      if (sVal === undefined && oInput && oInput.getValue) {
        sVal = oInput.getValue();
      }
      var oAppState = this.getModel("appState");
      if (oAppState) {
        var sRaw = String(sVal || "");
        var sTrimmed = sRaw.trim();
        oAppState.setProperty("/delivery/poNumber", sRaw);
        oAppState.setProperty("/orderHeader/poNumber", sTrimmed);
        oAppState.setProperty("/review/orderDetails/applicationId", sTrimmed);
        oAppState.setProperty(
          "/delivery/poNumberError",
          sTrimmed ? "" : this.getText("poNumberMandatoryError")
        );
      }
      this._updateDeliveryStepValidation();
    },

    onPoNumberChange: function (oEvent) {
      var oInput = oEvent.getSource();
      var sVal = oEvent.getParameter("value");
      if (sVal === undefined && oInput && oInput.getValue) {
        sVal = oInput.getValue();
      }
      var sTrimmed = String(sVal || "").trim();
      var oAppState = this.getModel("appState");
      if (oAppState) {
        oAppState.setProperty("/delivery/poNumber", sTrimmed);
        oAppState.setProperty("/orderHeader/poNumber", sTrimmed);
        oAppState.setProperty("/review/orderDetails/applicationId", sTrimmed);
        oAppState.setProperty(
          "/delivery/poNumberError",
          sTrimmed ? "" : this.getText("poNumberMandatoryError")
        );
      }
      if (oInput && oInput.setValue && sTrimmed !== sVal) {
        oInput.setValue(sTrimmed);
      }
      this._updateDeliveryStepValidation();
    },

    onRequestedDeliveryDateChange: function (oEvent) {
      var sValue = oEvent.getParameter("value");
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/delivery/requestedDeliveryDate", sValue);
      oAppState.setProperty("/review/shippingDetails/requestedDeliveryDate", sValue);
      MessageToast.show(this.getText("requestedDeliveryDateToast", [sValue]));
    },

    onSingleShipmentChange: function (oEvent) {
      var bState = oEvent.getParameter("state");
      var oAppState = this.getModel("appState");
      var sSingleShipLabel = this.getText(bState ? "yesLabel" : "noLabel");
      oAppState.setProperty("/delivery/singleShipment", bState);
      oAppState.setProperty("/review/shippingDetails/singleShipment", sSingleShipLabel);
      MessageToast.show(this.getText("singleShipmentToast", [sSingleShipLabel]));
    },

    onCarrierChange: function (oEvent) {
      var sParamVal = oEvent.getParameter("value");
      var sText = sParamVal !== undefined ? sParamVal : (oEvent.getSource() && oEvent.getSource().getValue ? oEvent.getSource().getValue() : "");
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/delivery/carrier", sText);
      oAppState.setProperty("/review/shippingDetails/carrier", sText);
    },

    onShippingMethodChange: function (oEvent) {
      var sParamVal = oEvent.getParameter("value");
      var sText = sParamVal !== undefined ? sParamVal : (oEvent.getSource() && oEvent.getSource().getValue ? oEvent.getSource().getValue() : "");
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/delivery/shipping", sText);
      oAppState.setProperty("/review/shippingDetails/shipping", sText);
    },

    onIncotermsChange: function (oEvent) {
      var sParamVal = oEvent.getParameter("value");
      var sText = sParamVal !== undefined ? sParamVal : (oEvent.getSource() && oEvent.getSource().getValue ? oEvent.getSource().getValue() : "");
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/delivery/incoterms", sText);
      oAppState.setProperty("/review/shippingDetails/incoterms", sText);
    },

    onFileSizeExceed: function (oEvent) {
      MessageBox.error(this.getText("fileSizeLimitError"), {
        title: this.getText("fileSizeLimitTitle")
      });
      var oUploader = oEvent.getSource();
      if (oUploader && typeof oUploader.clear === "function") {
        oUploader.clear();
      }
    },

    onFileSelected: function (oEvent) {
      var oUploader = oEvent.getSource();
      var aFiles = oEvent.getParameter("files");
      var oFile = (aFiles && aFiles.length > 0)
        ? aFiles[0]
        : (oUploader.getDomRef && oUploader.getDomRef("fu") && oUploader.getDomRef("fu").files ? oUploader.getDomRef("fu").files[0] : null);

      if (!oFile) {
        return;
      }

      // 2MB size restriction (2 * 1024 * 1024 bytes)
      var MAX_SIZE = 2 * 1024 * 1024;
      if (oFile.size > MAX_SIZE) {
        var nSizeMb = (oFile.size / (1024 * 1024)).toFixed(2);
        MessageBox.error(this.getText("fileSizeSelectedMbError", [nSizeMb]), {
          title: this.getText("fileSizeLimitTitle")
        });
        if (oUploader && typeof oUploader.clear === "function") {
          oUploader.clear();
        }
        return;
      }

      var that = this;
      var oReader = new FileReader();
      oReader.onload = function (e) {
        var sDataUrl = e.target.result;
        var sFileName = oFile.name;
        var isPdf = sFileName.toLowerCase().endsWith(".pdf") || oFile.type === "application/pdf";
        var sSizeFormatted = oFile.size >= 1024 * 1024
          ? that.getText("fileSizeMbFormat", [(oFile.size / (1024 * 1024)).toFixed(1)])
          : that.getText("fileSizeKbFormat", [(oFile.size / 1024).toFixed(1)]);

        var sBase64Data = "";
        if (typeof sDataUrl === "string" && sDataUrl.indexOf(",") !== -1) {
          sBase64Data = sDataUrl.split(",")[1];
        } else {
          sBase64Data = sDataUrl || "";
        }

        var sFileType = oFile.type || "";
        if (!sFileType && sFileName.indexOf(".") !== -1) {
          sFileType = sFileName.split(".").pop().toUpperCase();
        }
        if (sFileType.length > 20) {
          sFileType = sFileType.substring(0, 20);
        }

        var dNow = new Date();
        var sFormattedDate = (dNow.getMonth() + 1) + "/" + dNow.getDate() + "/" + dNow.getFullYear();

        var oNewAttachment = {
          AttaId: sFileName,
          Descr: sFileName,
          FileData: sBase64Data,
          id: sFileName,
          fileName: sFileName,
          name: sFileName,
          fileSize: sSizeFormatted,
          size: sSizeFormatted,
          fileType: sFileType,
          uploadDate: sFormattedDate,
          isPdf: isPdf,
          url: sDataUrl
        };

        that.saveAttachmentToUploadSet(oNewAttachment, "DRAFT", function () {
          that._addAttachmentLocally(oNewAttachment);
          MessageToast.show(that.getText("attachmentSavedUploadSetToast", [sFileName]));
        }, function (oErr) {
          that._showBackendError(oErr, that.getText("attachmentUploadErrorTitle"));
        });

        if (oUploader && typeof oUploader.clear === "function") {
          oUploader.clear();
        }
      };

      oReader.readAsDataURL(oFile);
    },

    saveAttachmentToUploadSet: function (oAttachment, sSoNo, fnSuccess, fnError) {
      var oODataModel = this._getSalesOrderManageODataModel();
      if (!oODataModel) {
        if (fnError) fnError(new Error(this.getText("odataModelNotAvailableError")));
        return;
      }
      var sOrderNo = sSoNo || "DRAFT";
      var sFileName = oAttachment.fileName || oAttachment.FileName || oAttachment.name || oAttachment.AttaId || "attachment";
      var sFileType = oAttachment.fileType || oAttachment.FileType || "DOC";
      if (sFileType.length > 20) {
        sFileType = sFileType.substring(0, 20);
      }
      var sFileData = oAttachment.FileData || "";
      if (sFileData.indexOf(",") !== -1) {
        sFileData = sFileData.split(",")[1];
      }

      var oPayload = {
        SoNo: sOrderNo,
        FileName: sFileName,
        FileType: sFileType,
        FileData: sFileData
      };

      var that = this;
      oODataModel.create("/UploadSet", oPayload, {
        success: function (oData) {
          if (fnSuccess) fnSuccess(oData);
        },
        error: function (oErr) {
          if (fnError) {
            fnError(oErr);
          } else {
            that._showBackendError(oErr, that.getText("attachmentUploadErrorTitle"));
          }
        }
      });
    },

    readDocViewSet: function (sSoNo, fnCallback) {
      var oODataModel = this._getSalesOrderManageODataModel();
      var oAppState = this.getModel("appState");
      var that = this;
      if (!oODataModel || !oAppState) {
        return;
      }

      var aFilters = [];
      if (sSoNo && sSoNo !== "DRAFT") {
        aFilters.push(new Filter("SoNo", FilterOperator.EQ, sSoNo));
      }

      oODataModel.read("/Doc_viewSet", {
        filters: aFilters,
        success: function (oData) {
          var aResults = (oData && oData.results) ? oData.results : [];
          if (aResults.length > 0) {
            var aMapped = aResults.map(function (item) {
              var sAttaId = item.AttaId || "";
              var sDescr = item.Descr || sAttaId || that.getText("attachmentDefaultName");
              var sFileData = item.FileData || "";
              var sFileName = sDescr || sAttaId || "document";
              var isPdf = sFileName.toLowerCase().endsWith(".pdf");

              var sDataUrl = "";
              if (sFileData) {
                if (sFileData.startsWith("data:")) {
                  sDataUrl = sFileData;
                } else {
                  var sMime = isPdf ? "application/pdf" : "application/octet-stream";
                  sDataUrl = "data:" + sMime + ";base64," + sFileData;
                }
              }

              return {
                AttaId: sAttaId,
                Descr: sDescr,
                FileData: sFileData,
                id: sAttaId || ("att_" + Date.now()),
                fileName: sFileName,
                name: sFileName,
                fileSize: that.getText("documentFallbackLabel"),
                size: that.getText("documentFallbackLabel"),
                fileType: isPdf ? "application/pdf" : that.getText("documentFallbackLabel"),
                uploadDate: new Date().toLocaleDateString(),
                isPdf: isPdf,
                url: sDataUrl
              };
            });

            oAppState.setProperty("/delivery/attachments", aMapped);
            oAppState.setProperty("/attachments", aMapped);
            oAppState.refresh(true);
          }
          if (fnCallback) fnCallback(aResults);
        },
        error: function (oError) {
          that._showBackendError(oError, that.getText("documentLoadErrorTitle"));
        }
      });
    },

    onRefreshDocViewSet: function () {
      var oAppState = this.getModel("appState");
      var sSoNo = (oAppState && oAppState.getProperty("/orderNumber")) || "DRAFT";
      MessageToast.show(this.getText("refreshingAttachmentsToast"));
      this.readDocViewSet(sSoNo);
    },

    _addAttachmentLocally: function (oNewAttachment) {
      var oAppState = this.getModel("appState");
      if (oAppState) {
        var aAttachments = oAppState.getProperty("/delivery/attachments") || [];
        var bExists = aAttachments.some(function (att) {
          return (att.fileName === oNewAttachment.fileName) || (att.AttaId === oNewAttachment.AttaId) || (att.name === oNewAttachment.name);
        });
        if (!bExists) {
          aAttachments.push(oNewAttachment);
          oAppState.setProperty("/delivery/attachments", aAttachments);
          oAppState.setProperty("/attachments", aAttachments);
          oAppState.refresh(true);
        } else {
          MessageToast.show(this.getText("duplicateAttachmentToast"));
        }
      }
    },

    onAttachmentPress: function (oEvent) {
      var oSource = oEvent.getSource();
      var oContext = oSource.getBindingContext("appState") || oSource.getBindingContext("soc_cart") || oSource.getBindingContext();
      var oAttachment = oContext ? oContext.getObject() : null;
      if (!oAttachment) {
        return;
      }

      var sFileName = oAttachment.Descr || oAttachment.fileName || oAttachment.name || oAttachment.AttaId || "attachment";
      var isPdf = oAttachment.isPdf || sFileName.toLowerCase().endsWith(".pdf") || oAttachment.fileType === "application/pdf";

      var sUrl = oAttachment.url;
      if (!sUrl && oAttachment.FileData) {
        if (oAttachment.FileData.startsWith("data:")) {
          sUrl = oAttachment.FileData;
        } else {
          var mime = isPdf ? "application/pdf" : "application/octet-stream";
          sUrl = "data:" + mime + ";base64," + oAttachment.FileData;
        }
      }

      if (isPdf) {
        if (sUrl) {
          if (sUrl.startsWith("data:")) {
            try {
              var parts = sUrl.split(',');
              var mimeMatch = parts[0].match(/:(.*?);/);
              var mimeType = mimeMatch ? mimeMatch[1] : 'application/pdf';
              var byteCharacters = atob(parts[1]);
              var byteNumbers = new Array(byteCharacters.length);
              for (var i = 0; i < byteCharacters.length; i++) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
              }
              var byteArray = new Uint8Array(byteNumbers);
              var blob = new Blob([byteArray], { type: mimeType });
              var blobUrl = URL.createObjectURL(blob);
              var win = window.open(blobUrl, "_blank");
              if (!win) {
                var a = document.createElement("a");
                a.href = blobUrl;
                a.target = "_blank";
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
              }
            } catch (err) {
              window.open(sUrl, "_blank");
            }
          } else {
            window.open(sUrl, "_blank");
          }
        } else {
          MessageToast.show(this.getText("attachmentContentUnavailable"));
        }
      } else {
        if (sUrl) {
          var downloadLink = document.createElement("a");
          downloadLink.href = sUrl;
          downloadLink.download = sFileName;
          document.body.appendChild(downloadLink);
          downloadLink.click();
          document.body.removeChild(downloadLink);
          MessageToast.show(this.getText("downloadingFileToast", [sFileName]));
        } else {
          MessageToast.show(this.getText("attachmentContentUnavailable"));
        }
      }
    },

    onDeleteAttachment: function (oEvent) {
      var oSource = oEvent.getSource();
      var oContext = oSource.getBindingContext("appState") || oSource.getBindingContext("soc_cart") || oSource.getBindingContext();
      if (!oContext) {
        var oListItem = oEvent.getParameter && oEvent.getParameter("listItem");
        if (oListItem) {
          oContext = oListItem.getBindingContext("appState") || oListItem.getBindingContext("soc_cart") || oListItem.getBindingContext();
        }
      }
      if (!oContext) {
        return;
      }
      var sPath = oContext.getPath();
      var iIndex = parseInt(sPath.split("/").pop(), 10);
      var oAppState = this.getModel("appState");
      var oAttachment = oContext.getObject();
      var sName = oAttachment ? (oAttachment.fileName || oAttachment.name || oAttachment.Descr || this.getText("attachmentDefaultName")) : this.getText("attachmentDefaultName");
      var that = this;

      MessageBox.confirm(this.getText("removeAttachmentConfirm", [sName]), {
        title: this.getText("removeAttachmentTitle"),
        actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
        emphasizedAction: MessageBox.Action.DELETE,
        onClose: function (sAction) {
          if (sAction === MessageBox.Action.DELETE) {
            var aAttachments = oAppState.getProperty("/delivery/attachments") || [];
            aAttachments.splice(iIndex, 1);
            oAppState.setProperty("/delivery/attachments", aAttachments);
            oAppState.setProperty("/attachments", aAttachments);
            oAppState.refresh(true);
            MessageToast.show(that.getText("attachmentRemovedToast"));
          }
        }
      });
    },

    onAttachmentFileChange: function (oEvent) {
      this.onFileSelected(oEvent);
    },

    onTriggerAddAttachment: function () {
      MessageToast.show(this.getText("chooseFileBrowseToast"));
    },

    onToggleSameAsBilling: function (oEvent) {
      var bState = oEvent.getParameter("state");
      var oAppState = this.getModel("appState");
      oAppState.setProperty("/delivery/sameAsBilling", bState);

      if (!bState) {
        this.onChangeDifferentAddress();
      } else {
        MessageToast.show(this.getText("reusingBillingAddressToast"));
      }
      this._updatePendingActionText();
    },

    onChangeDifferentAddress: function () {
      var that = this;
      var oAppState = this.getModel("appState");

      this.openAddressValidationDialog("Ship-To", function (oSelectedAddress, response) {
        if (oSelectedAddress) {
          var oDiff = {
            street: oSelectedAddress.street,
            streetNumber: oSelectedAddress.streetNumber || "",
            streetName: oSelectedAddress.streetName || "",
            suburb: oSelectedAddress.suburb || "",
            city: oSelectedAddress.city,
            postalCode: oSelectedAddress.postalCode,
            region: oSelectedAddress.region || oSelectedAddress.province,
            country: oSelectedAddress.country || that.getText("defaultCountrySouthAfrica"),
            formatted: oSelectedAddress.formatted,
            status: oSelectedAddress.status || "MODIFIED",
            statusState: that.formatter.addressStatusState(oSelectedAddress.status),
            note: oSelectedAddress.note || that.getText("selectedShipToDeliveryNote", [oSelectedAddress.status]),
            deliveryPartner: oSelectedAddress.deliveryPartner || null,
            score: oSelectedAddress.score || null,
            scoreString: oSelectedAddress.scoreString || "",
            dwellingType: oSelectedAddress.dwellingType || "HOUSE"
          };
          oAppState.setProperty("/delivery/differentAddress", oDiff);
          if (oSelectedAddress.deliveryPartner) {
            oAppState.setProperty("/delivery/shipTo", oSelectedAddress.deliveryPartner);
            oAppState.setProperty("/orderHeader/shipToParty", oSelectedAddress.deliveryPartner);
          }
          oAppState.setProperty("/shipToCaptureResponse", response);
          that._updatePendingActionText();
          MessageToast.show(that.getText("shipToAddressUpdatedToast", [oDiff.status]));
        }
      });
    },

    _updatePendingActionText: function () {
      var oAppState = this.getModel("appState");
      var bSame = oAppState.getProperty("/delivery/sameAsBilling");
      var sStatus = bSame
        ? oAppState.getProperty("/customer/address/status")
        : oAppState.getProperty("/delivery/differentAddress/status");

      var sPendingAction = "";
      if (sStatus === "NEW") {
        sPendingAction = this.getText("pendingActionCreateFull");
      } else if (sStatus === "MODIFIED") {
        sPendingAction = this.getText("pendingActionUpdateFull");
      } else {
        sPendingAction = this.getText("pendingActionNoneFull");
      }
      oAppState.setProperty("/pendingActionText", sPendingAction);
    },

    // ========================================================
    // STEP 7: REVIEW & ORDER CREATION (Screen 15 & 16)
    // ========================================================
    onShippingInstructionsLiveChange: function (oEvent) {
      var sValue = String((oEvent && oEvent.getParameter && oEvent.getParameter("value")) || "");
      var oAppState = this.getModel("appState");
      if (oAppState) {
        oAppState.setProperty("/delivery/shippingInstructions", sValue);
        oAppState.setProperty("/review/shippingDetails/shippingInstructions", sValue);
      }
    },

    onNotesToReceiverLiveChange: function (oEvent) {
      var sValue = String((oEvent && oEvent.getParameter && oEvent.getParameter("value")) || "");
      var oAppState = this.getModel("appState");
      if (oAppState) {
        oAppState.setProperty("/delivery/notesToReceiver", sValue);
        oAppState.setProperty("/review/shippingDetails/notesToReceiver", sValue);
      }
    },

    onWizardComplete: function () {
      this.onCreateSalesOrder();
    },

    onCancelSalesOrderPress: function () {
      var that = this;
      MessageBox.confirm(this.getText("cancelSalesOrderConfirmMsg"), {
        title: this.getText("cancelSalesOrderConfirmTitle"),
        actions: [MessageBox.Action.YES, MessageBox.Action.NO],
        emphasizedAction: MessageBox.Action.NO,
        onClose: function (sAction) {
          if (sAction === MessageBox.Action.YES) {
            that.onCreateNewOrderReset();
            MessageToast.show(that.getText("salesOrderCancelledToast"));
          }
        }
      });
    },

    onCreateSalesOrder: function () {
      var oAppState = this.getModel("appState");
      var aCartCheck = oAppState.getProperty("/cart") || [];
      var bMissingSalesPerson = false;
      for (var spIdx = 0; spIdx < aCartCheck.length; spIdx++) {
        var sSpId = String((aCartCheck[spIdx] && aCartCheck[spIdx].salesPersonId) || "").trim();
        var sSpErr = this._validateSalesPersonIdValue(sSpId);
        if (sSpErr) {
          aCartCheck[spIdx].salesPersonIdError = sSpErr;
          bMissingSalesPerson = true;
        } else {
          aCartCheck[spIdx].salesPersonIdError = "";
        }
      }
      if (bMissingSalesPerson) {
        oAppState.setProperty("/cart", aCartCheck);
        this._updateProductsStepValidation();
        MessageBox.error(this.getText("salesPersonIdWizardValidationError"), {
          title: this.getText("validationErrorTitle")
        });
        return;
      }

      var sPoNumber = String(oAppState.getProperty("/delivery/poNumber") || oAppState.getProperty("/orderHeader/poNumber") || "").trim();
      if (!sPoNumber) {
        oAppState.setProperty("/delivery/poNumberError", this.getText("poNumberMandatoryError"));
        this._updateDeliveryStepValidation();
        MessageBox.error(this.getText("poNumberMandatoryCreateError"), {
          title: this.getText("validationErrorTitle")
        });
        return;
      }
      oAppState.setProperty("/delivery/poNumberError", "");

      var that = this;
      MessageBox.confirm(this.getText("createSalesOrderConfirmMsg"), {
        title: this.getText("createSalesOrderConfirmTitle"),
        actions: [MessageBox.Action.YES, MessageBox.Action.NO],
        emphasizedAction: MessageBox.Action.YES,
        onClose: function (sAction) {
          if (sAction === MessageBox.Action.YES) {
            that._executeCreateSalesOrder();
          }
        }
      });
    },

    _executeCreateSalesOrder: function () {
      var oAppState = this.getModel("appState");

      var sPriority = (oAppState.getProperty("/orderFinal/shipmentPriority") || "").trim();
      var sPriorityText = sPriority === "01" ? this.getText("priorityImmediate") : (sPriority === "02" ? this.getText("priorityHigh") : (sPriority === "03" ? this.getText("priorityStandard") : (sPriority === "04" ? this.getText("priorityLow") : "")));

      // Assemble complete sales order record for ZSD_SALESORDER_MANAGE_SRV SalesOrderSet & local order list
      var oCustomer = oAppState.getProperty("/customer") || {};
      var oOrderHeader = oAppState.getProperty("/orderHeader") || {};
      var oDelivery = oAppState.getProperty("/delivery") || {};
      var oPricing = oAppState.getProperty("/pricing") || { netValue: 0, discounts: 0, vat: 0, deliveryFee: 0, total: 0 };
      var aCart = oAppState.getProperty("/cart") || [];
      var oReview = oAppState.getProperty("/review") || {};
      var oAddr = (oDelivery.address && oDelivery.address.street) ? oDelivery.address : (oCustomer.address || {});

      var sCustomerSelectedName = oCustomer.name || (oCustomer.firstName ? (oCustomer.firstName + " " + (oCustomer.lastName || "")) : (oCustomer.companyName || "Thabo Mokoena"));
      var sSelectedCustomerBp = String(oCustomer.selectedBpNumber || oCustomer.bpNumber || oCustomer.BpId || "").trim();
      var sCustAddrUpdatedBp = (oCustomer.addressUpdated === true) ? String(oCustomer.bpNumber || oCustomer.BpId || "").trim() : "";
      var sAddressCreatedCustomerNo = String(oAppState.getProperty("/delivery/addressCreatedCustomerNo") || "").trim();
      var sDelMethodForCust = String(oDelivery.methodKey || "CND").trim().toUpperCase();
      var bDeliveryAddrCreated = (sDelMethodForCust === "CND") && (oAppState.getProperty("/delivery/deliveryAddressUpdated") === true) && !!sAddressCreatedCustomerNo;
      var sEffectiveCreatedCustomerNo = bDeliveryAddrCreated ? sAddressCreatedCustomerNo : sCustAddrUpdatedBp;
      var sCustomerName = (bDeliveryAddrCreated && oAppState.getProperty("/delivery/deliveryAddressCustomerName"))
        ? String(oAppState.getProperty("/delivery/deliveryAddressCustomerName")).trim()
        : sCustomerSelectedName;

      var sCustomerBp = sEffectiveCreatedCustomerNo
        ? sEffectiveCreatedCustomerNo
        : (sSelectedCustomerBp || oAppState.getProperty("/delivery/shipTo") || "1000234588");
      var sShipToBp = (oAppState.getProperty("/delivery/userSelectedShipTo") === true && oAppState.getProperty("/delivery/shipTo"))
        ? String(oAppState.getProperty("/delivery/shipTo")).trim()
        : (sEffectiveCreatedCustomerNo
            ? sEffectiveCreatedCustomerNo
            : (String(oAppState.getProperty("/delivery/shipTo") || "").trim() || sSelectedCustomerBp || "1000234588"));
      var sOrderIdNumber = oCustomer.idPassport || (oCustomer.regNo || "8804125089085");
      var sCustomerPhone = oCustomer.telephone || (oDelivery.shipToAddress && oDelivery.shipToAddress.phone) || "+27 82 555 0192";
      var sCustomerEmail = oCustomer.email || "customer@example.com";

      var sDeliveryAddress = "";
      if (oDelivery.methodKey === "CND") {
        sDeliveryAddress = (oDelivery.address && oDelivery.address.formatted) || (oCustomer.address && oCustomer.address.formatted) || "12 Rivonia Road, Sandton, 2196, Gauteng";
      } else if (oDelivery.methodKey === "CNC") {
        sDeliveryAddress = (oDelivery.collectionStore && (oDelivery.collectionStore.storeName + ", " + oDelivery.collectionStore.address)) || "Centurion Lifestyle Centre, Shop 18, Lenchen Ave, Centurion";
      } else {
        sDeliveryAddress = (oDelivery.bopisAddress && oDelivery.bopisAddress.address) || "Sandton City Store, Shop L38, Sandton";
      }

      var dNow = new Date();
      var aMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      var sToday = dNow.getDate() + " " + aMonths[dNow.getMonth()] + " " + dNow.getFullYear();
      var sPad2 = function (n) { return n < 10 ? "0" + n : String(n); };
      var sTodayYyyyMmDd = dNow.getFullYear() + sPad2(dNow.getMonth() + 1) + sPad2(dNow.getDate());
      var sTodayFormatted = aMonths[dNow.getMonth()] + " " + sPad2(dNow.getDate()) + ", " + dNow.getFullYear();

      var sRequestedDateYyyyMmDd = sTodayYyyyMmDd;
      var sRawReqDate = oDelivery.requestedDeliveryDate || (oReview.shippingDetails && oReview.shippingDetails.requestedDeliveryDate) || "";
      if (sRawReqDate) {
        var dParsedReq = new Date(sRawReqDate);
        if (!isNaN(dParsedReq.getTime())) {
          sRequestedDateYyyyMmDd = dParsedReq.getFullYear() + sPad2(dParsedReq.getMonth() + 1) + sPad2(dParsedReq.getDate());
        }
      }

      var sDefaultSite = String(oAppState.getProperty("/defaultSite") || "").trim();
      var that = this;

      var aOrderItems = aCart.map(function (c, idx) {
        var nItemPrice = Number(c.netPrice || c.price || 0);
        var nItemQty = Number(c.qty || 1);
        var sItemSite = String(c.site || c.Site || c.delsite || sDefaultSite || that._getResolvedSite(c.articleId || c.id) || "").trim();
        var sItemCat = String(c.itemCat || c.itemCatagory || (c.itemCategories && c.itemCategories[0] && c.itemCategories[0].pstyv) || "").trim();
        var sSalesPersonId = String(c.salesPersonId || c.salesPerson || "").trim();
        var sRawItemNo = String((idx + 1) * 10);
        while (sRawItemNo.length < 6) {
          sRawItemNo = "0" + sRawItemNo;
        }
        return {
          item: String((idx + 1) * 10),
          rawItemNumber: sRawItemNo,
          articleId: c.articleId || c.id,
          name: c.name || c.description,
          description: c.description || c.name,
          category: c.category,
          qty: nItemQty,
          netPrice: nItemPrice,
          netValue: Number(c.netValue || (nItemQty * nItemPrice)),
          routingTarget: c.routingTarget || c.sourcingStatusText,
          sourcingStatusText: c.sourcingStatusText,
          um: c.um,
          availableQty: Number(c.availableQty || nItemQty),
          site: sItemSite,
          Site: sItemSite,
          itemCat: sItemCat,
          extendedGuarantee: c.extendedGuarantee || "-",
          salesPersonId: sSalesPersonId,
          priceOverride: (c.priceOverride === "Y" || c.overRideCond === "ZPRO") ? "Y" : ""
        };
      });

      var aODataOrderItems = aOrderItems.map(function (item, idx) {
        var sItemNo = String((idx + 1) * 10);
        while (sItemNo.length < 6) {
          sItemNo = "0" + sItemNo;
        }
        return {
          ItemNumber: sItemNo,
          SalesOrderNumber: "0",
          Product: String(item.articleId || "").slice(0, 18),
          MaterialNumber: String(item.articleId || "").slice(0, 18),
          ProductName: String(item.description || item.name || ""),
          Quantity: Number(item.qty || 1).toFixed(3),
          UnitofMeasure: String(item.um || "EA").slice(0, 3),
          NetAmount: Number(item.netValue || 0).toFixed(3),
          RequestedDeliveryDate: sRequestedDateYyyyMmDd,
          EstimatedDeliveryDate: sRequestedDateYyyyMmDd,
          AvailableQuantity: Number(item.availableQty || item.qty || 1).toFixed(3),
          FinalPrice: Number(item.netPrice || 0).toFixed(3),
          Currency: "ZAR",
          UnitofMeasureTxt: String(item.um || "EA").slice(0, 10),
          Site: String(item.site || item.Site || "").trim().slice(0, 4),
          Pstyv: String(item.itemCat || "").trim().slice(0, 4),
          Salesper: String(item.salesPersonId || "").trim(),
          Priceoverride: item.priceOverride === "Y" ? "Y" : ""
        };
      });

      var mMethodToVsbed = { "CND": "01", "CNC": "02", "CNP": "03" };
      var sSelectedMethodKey = String(oDelivery.methodKey || "CND").trim().toUpperCase();
      var sVsbedKey = String(oDelivery.vsbed || mMethodToVsbed[sSelectedMethodKey] || sSelectedMethodKey || "").trim();

      var fnSubmitCreateOrder = function () {
        var oOrgStructFields = that._getOrgStructFields(aOrderItems, sDefaultSite);

        var oSalesOrderPayload = {
          Indicator: "X",
          Payee: String(oDelivery.payee || sSelectedCustomerBp || sCustomerBp).slice(0, 10),
          SalesOrderSimulation: false,
          SalesOrderNumber: "0",
          SalesOrdType: String(oOrderHeader.orderType || "ZOR").slice(0, 4),
          CustomerID: String(sCustomerBp).slice(0, 10),
          CustomerName: String(sCustomerName).slice(0, 35),
          PO: String(oDelivery.poNumber || oOrderHeader.poNumber || "").trim().slice(0, 35),
          PromotionCode: String(oOrderHeader.promotionCode || ""),
          TotalAmount: Number(oPricing.total || 0).toFixed(3),
          OrderDate: sTodayYyyyMmDd,
          RequestedDate: sRequestedDateYyyyMmDd,
          PaymentTerms: String(oOrderHeader.paymentTermsCode || "001").slice(0, 3),
          SingleShipment: true,
          SalesOrganization: oOrgStructFields.SalesOrganization,
          DistributionChannel: oOrgStructFields.DistributionChannel,
          Division: oOrgStructFields.Division,
          OrderItemCount: aODataOrderItems.length,
          ShipToContact: String(sCustomerName),
          ShipToAddressLine1: String((oAddr && oAddr.street) || sDeliveryAddress || "").slice(0, 35),
          ShipToAddressLine2: String((oAddr && oAddr.suburb) || "").slice(0, 35),
          ShipToCity: String((oAddr && oAddr.city) || "").slice(0, 35),
          ShipToCountry: String((oAddr && oAddr.country) || "ZA").slice(0, 3),
          ShipToRegion: String((oAddr && (oAddr.region || oAddr.province)) || "").slice(0, 3),
          ShipToPostalCode: String((oAddr && oAddr.postalCode) || "").slice(0, 10),
          ShippingIncoTerms: String(oDelivery.incoterms || (oReview.shippingDetails && oReview.shippingDetails.incoterms) || ""),
          ShippingCarrier: String(oDelivery.carrier || (oReview.shippingDetails && oReview.shippingDetails.carrier) || ""),
          Status: "",
          Currency: "ZAR",
          ShipToPartnerID: String(sShipToBp).slice(0, 10),
          ShipToPartnerName: String(sCustomerName).slice(0, 35),
          ShipmentInstruction: String(oDelivery.shippingInstructions || oDelivery.instructions || (oReview.shippingDetails && (oReview.shippingDetails.shippingInstructions || oReview.shippingDetails.instructions)) || "").slice(0, 132),
          NotesToReceiver: String(oDelivery.notesToReceiver || (oReview.shippingDetails && (oReview.shippingDetails.notesToReceiver || oReview.shippingDetails.notes)) || "").slice(0, 132),
          Tax: Number(oPricing.vat || 0).toFixed(3),
          Freight: Number(oPricing.deliveryFee || 0).toFixed(3),
          GrandTotal: Number(oPricing.total || 0).toFixed(3),
          SODESP: "",
          Vsbed: sVsbedKey.slice(0, 2),
          OrderItemSet: aODataOrderItems
        };

        function finalizeSalesOrderCreate(sSalesOrderNo, sReservationErrorMsg) {
          sap.ui.core.BusyIndicator.hide();
          var sFinalSoNo = sSalesOrderNo || "";

          oAppState.setProperty("/orderFinal/salesOrderNo", sFinalSoNo);
          oAppState.setProperty("/orderFinal/shipToBp", sShipToBp);
          oAppState.setProperty("/orderFinal/shipmentPriorityText", sPriorityText);
          oAppState.setProperty("/orderFinal/isSaved", true);

          var oNewOrderRecord = {
            salesOrderNo: sFinalSoNo,
            orderDate: sToday,
            status: that.getText("orderStatusCreated"),
            statusState: "Success",
            customerName: sCustomerName,
            customerBp: sCustomerBp,
            customerIdNumber: sOrderIdNumber,
            customerMobile: sCustomerPhone,
            customerEmail: sCustomerEmail,
            soldToParty: sSelectedCustomerBp || sCustomerBp,
            shipToParty: sShipToBp,
            orderType: oOrderHeader.orderType,
            orderTypeName: oOrderHeader.orderTypeName,
            orderTypeDesc: (oOrderHeader.orderType) + " · " + (oOrderHeader.orderTypeName),
            tvLicenseType: (String(oOrderHeader.tvLicenseType || "").trim() === "00") ? "" : (oOrderHeader.tvLicenseType || ""),
            tvLicenseDesc: (String(oOrderHeader.tvLicenseType || "").trim() === "00") ? "" : (oOrderHeader.tvLicenseTypeText || ""),
            tvLicenseDisplay: (function () {
              var sTvKey = String(oOrderHeader.tvLicenseType || "").trim();
              if (sTvKey === "00") {
                return "";
              }
              var sTvTxt = String(oOrderHeader.tvLicenseTypeText || "").trim();
              if (!sTvKey) {
                return sTvTxt;
              }
              if (!sTvTxt || sTvTxt === sTvKey) {
                return sTvKey;
              }
              return sTvTxt.indexOf(sTvKey + " - ") === 0 ? sTvTxt : (sTvKey + " - " + sTvTxt);
            })(),
            poNumber: oSalesOrderPayload.PO || ("PO-" + sFinalSoNo),
            salesOrg: oOrgStructFields.SalesOrganization,
            paymentTerms: oOrderHeader.paymentTerms,
            vsbed: sVsbedKey,
            deliveryMethod: sVsbedKey,
            deliveryMethodDesc: oDelivery.methodTitle,
            deliveryMethodDisplay: sVsbedKey && oDelivery.methodTitle ? (sVsbedKey + " - " + oDelivery.methodTitle) : (oDelivery.methodTitle || sVsbedKey),
            deliveryMethodTitle: oDelivery.methodTitle,
            deliveryType: oDelivery.methodKey === "CND" ? that.getText("deliveryTypeDelivery") : that.getText("deliveryTypePick"),
            deliveryAddress: sDeliveryAddress,
            supplyingSite: oDelivery.methodKey === "CND" ? that.getText("dcCenturionDisplay") : ((oDelivery.collectionStore && oDelivery.collectionStore.storeName) || that.getText("storeCenturionCollectionLabel")),
            shippingPoint: oDelivery.methodKey === "CND" ? "SP-01" : "SP-STORE",
            carrier: (oDelivery.carrier || (oReview.shippingDetails && oReview.shippingDetails.carrier)) || "",
            incoterms: (oDelivery.incoterms || (oReview.shippingDetails && oReview.shippingDetails.incoterms)) || "",
            requestedDeliveryDate: oDelivery.requestedDeliveryDate || (oReview.shippingDetails && oReview.shippingDetails.requestedDeliveryDate) || sTodayFormatted,
            shippingInstructions: oSalesOrderPayload.ShipmentInstruction,
            notesToReceiver: oSalesOrderPayload.NotesToReceiver,
            shipmentPriority: sPriority,
            shipmentPriorityText: sPriorityText,
            currency: "ZAR",
            pricing: {
              netValue: Number(oPricing.netValue || 0),
              discounts: Number(oPricing.discounts || 0),
              vat: Number(oPricing.vat || 0),
              total: Number(oPricing.total || 0)
            },
            totalAmount: Number(oPricing.total || 0),
            items: aOrderItems,
            attachments: JSON.parse(JSON.stringify((oDelivery && oDelivery.attachments && oDelivery.attachments.length > 0) ? oDelivery.attachments : (oAppState.getProperty("/delivery/attachments") || []))),
            posTransaction: sFinalSoNo,
            deliveryBlock: "",
            deliveryBlockText: "",
            deliveryBlockDisplay: that.getText("deliveryBlockNotBlocked"),
            financial: {
              totalPriceInclTax: Number(oPricing.total || 0),
              requestedDownpayment: Number(oPricing.total || 0),
              receivedDownpayment: Number(oPricing.total || 0)
            }
          };

          // Update in-memory salesOrders model
          var oSalesOrdersModel = that.getOwnerComponent().getModel("salesOrders");
          if (oSalesOrdersModel) {
            var aExistingOrders = oSalesOrdersModel.getProperty("/orders") || [];
            aExistingOrders.unshift(oNewOrderRecord);
            oSalesOrdersModel.setProperty("/orders", aExistingOrders);
            oSalesOrdersModel.setProperty("/filteredOrders", aExistingOrders);
          }

          // Save attachments with generated SO number
          var aOrderAttachments = oNewOrderRecord.attachments || [];
          if (aOrderAttachments && aOrderAttachments.length > 0) {
            aOrderAttachments.forEach(function (att) {
              that.saveAttachmentToUploadSet(att, sFinalSoNo);
            });
          }

          if (sReservationErrorMsg) {
            MessageBox.warning(that.getText("oaaUpdateResWarningMsg", [sFinalSoNo, sReservationErrorMsg]), {
              title: that.getText("oaaUpdateResErrorTitle"),
              actions: [MessageBox.Action.OK],
              emphasizedAction: MessageBox.Action.OK,
              onClose: function () {
                that.onCreateNewOrderReset();
                that.getRouter().navTo("salesOrderList");
              }
            });
            return;
          }

          MessageBox.success(that.getText("salesOrderCreatedSimpleMsg", [sFinalSoNo]), {
            title: that.getText("salesOrderCreatedTitle"),
            actions: [MessageBox.Action.OK],
            emphasizedAction: MessageBox.Action.OK,
            onClose: function () {
              that.onCreateNewOrderReset();
              that.getRouter().navTo("salesOrderList");
            }
          });
        }

        // Create Sales Order via ZSD_SALESORDER_MANAGE_SRV /SalesOrders
        var oSalesOrderManageModel = that._getSalesOrderManageODataModel();
        sap.ui.core.BusyIndicator.show(0);

        oSalesOrderManageModel.create("/SalesOrders", oSalesOrderPayload, {
          success: function (oData) {
            var sMsgType = String((oData && (oData.Messagetype || oData.messagetype || oData.MessageType)) || "").trim().toUpperCase();
            if (sMsgType === "E") {
              sap.ui.core.BusyIndicator.hide();
              var sMsgText = String((oData && (oData.Messagetext || oData.messagetext || oData.MessageText)) || "").trim()
                || that.getText("salesOrderCreateGenericError");
              MessageBox.error(sMsgText, {
                title: that.getText("salesOrderCreationErrorTitle")
              });
              return;
            }
            var sCreatedSoNo = (oData && (oData.SalesOrderNumber || oData.salesOrderNumber || oData.SoNo)) || "";

            var bReservationCreated = !!(oAppState && oAppState.getProperty("/delivery/oaaReservationCreated") === true);
            if (!bReservationCreated) {
              finalizeSalesOrderCreate(sCreatedSoNo, "");
              return;
            }

            // Update OAA sourcing reservation via ZOAA_UPDATE_WRAPPER_SRV /UpdateResReqSet after SO creation
            that._callOaaUpdateResReqWrapper(sCreatedSoNo).then(function () {
              finalizeSalesOrderCreate(sCreatedSoNo, "");
            }).catch(function (oResErr) {
              var sResErrMsg = (oResErr && oResErr.message)
                ? String(oResErr.message).trim()
                : (that._extractBackendErrorMessage
                  ? that._extractBackendErrorMessage(oResErr, that.getText("oaaUpdateResCallFailedError"))
                  : that.getText("oaaUpdateResCallFailedError"));
              finalizeSalesOrderCreate(sCreatedSoNo, sResErrMsg);
            });
          },
          error: function (oError) {
            sap.ui.core.BusyIndicator.hide();
            that._showBackendError(oError, that.getText("salesOrderCreationErrorTitle"));
          }
        });
      };

      if (!this._bOrgStructLoaded && !this._bOrgStructLoadError) {
        sap.ui.core.BusyIndicator.show(0);
        this._loadOrgStructSet().then(fnSubmitCreateOrder);
      } else {
        fnSubmitCreateOrder();
      }
    },

    onNavToSalesOrderList: function () {
      this.getRouter().navTo("salesOrderList");
    },

    onCreateNewOrderReset: function () {
      var oPrevAppState = this.getModel("appState");
      var aPrevSites = oPrevAppState ? (oPrevAppState.getProperty("/sites") || []) : [];
      var sPrevDefaultSite = oPrevAppState ? (oPrevAppState.getProperty("/defaultSite") || "") : "";
      var aPrevDeliveryMethods = oPrevAppState ? (oPrevAppState.getProperty("/delivery/deliveryMethods") || []) : [];
      var aPrevPickupPoints = oPrevAppState ? (oPrevAppState.getProperty("/delivery/pickupPoints") || []) : [];

      var oNewAppState = models.createAppStateModel(this.getResourceBundle());
      if (this._aOrgStruct) {
        oNewAppState.setProperty("/orgStructList", this._aOrgStruct);
      }
      if (aPrevSites && aPrevSites.length > 0) {
        oNewAppState.setProperty("/sites", aPrevSites);
      }
      if (sPrevDefaultSite) {
        oNewAppState.setProperty("/defaultSite", sPrevDefaultSite);
      }
      if (aPrevDeliveryMethods && aPrevDeliveryMethods.length > 0) {
        oNewAppState.setProperty("/delivery/deliveryMethods", aPrevDeliveryMethods);
        var oFirstMethod = aPrevDeliveryMethods[0];
        if (oFirstMethod) {
          oNewAppState.setProperty("/delivery/methodKey", oFirstMethod.methodKey);
          oNewAppState.setProperty("/delivery/vsbed", oFirstMethod.vsbed);
          oNewAppState.setProperty("/delivery/methodTitle", oFirstMethod.title);
          oNewAppState.setProperty("/delivery/methodSubtitle", oFirstMethod.subtitle);
          oNewAppState.setProperty("/delivery/cndExpanded", oFirstMethod.methodKey === "CND");
          oNewAppState.setProperty("/delivery/cncExpanded", oFirstMethod.methodKey === "CNC");
          oNewAppState.setProperty("/delivery/cnpExpanded", oFirstMethod.methodKey === "CNP");
          oNewAppState.setProperty("/review/shippingDetails/deliveryMethod", oFirstMethod.title);
        }
      }
      if (aPrevPickupPoints && aPrevPickupPoints.length > 0) {
        oNewAppState.setProperty("/delivery/pickupPoints", aPrevPickupPoints);
      }
      this.getOwnerComponent().setModel(oNewAppState, "appState");
      this.getView().setModel(oNewAppState, "appState");

      // Reset cached load flags so Step 5 always refreshes/renders cleanly on subsequent orders
      this._bDeliveryMethodsLoaded = false;
      this._oDeliveryMethodsLoadPromise = null;
      this._bBopisLoaded = false;
      this._oBopisLoadPromise = null;
      this._renderDeliveryMethodAccordion();

      var oMessagesModel = this.getView().getModel("messages");
      if (oMessagesModel) {
        oMessagesModel.setData([]);
      }
      if (sap.ui && sap.ui.getCore && sap.ui.getCore().getMessageManager) {
        sap.ui.getCore().getMessageManager().removeAllMessages();
      }

      var oWizardModel = this.getView().getModel("wizardModel");
      oWizardModel.setProperty("/orderCreated", false);
      oWizardModel.setProperty("/showNewCustomerCapture", false);
      oWizardModel.setProperty("/isCreatingNewCustomer", false);
      oWizardModel.setProperty("/customerSelected", false);
      oWizardModel.setProperty("/addressValidated", false);
      oWizardModel.setProperty("/showUpdateCustomerAddress", false);
      oWizardModel.setProperty("/customerAddressUpdateError", "");
      oWizardModel.setProperty("/isNewlyCreatedCustomer", false);
      oWizardModel.setProperty("/searchPanelExpanded", true);
      oWizardModel.setProperty("/newCustomerTypeIndex", 0);
      oWizardModel.setProperty("/selectedCategory", "All");
      this._clearAddressNameTitleValueStates("selectUpdateDelAddrTitle", "inputUpdateDelAddrName");
      oWizardModel.setProperty("/searchCriteria", {
        customerName: "",
        mobile: "",
        email: "",
        customerNumber: "",
        idNumber: "",
        orderOrAccountNo: "",
        dealNumber: "",
        plusMoreNumber: ""
      });
      oWizardModel.setProperty("/productSearchQuery", "");

      var oFileUploader = this.byId("deliveryFileUploader");
      if (oFileUploader && typeof oFileUploader.clear === "function") {
        oFileUploader.clear();
      }

      var oWizard = this.byId("salesOrderWizard");
      if (oWizard) {
        var oStep1 = this.byId("stepCustomer");
        var oStepConsent = this.byId("stepConsent");
        if (oStepConsent) {
          oStepConsent.setValidated(false);
        }
        var oStepOrderType = this.byId("stepOrderType");
        if (oStepOrderType) {
          oStepOrderType.setValidated(false);
        }
        var oStepProducts = this.byId("stepProducts");
        if (oStepProducts) {
          oStepProducts.setValidated(false);
        }
        var oStepDeliveryMethod = this.byId("stepDeliveryMethod");
        if (oStepDeliveryMethod) {
          oStepDeliveryMethod.setValidated(false);
        }
        var oStepDelivery = this.byId("stepDelivery");
        if (oStepDelivery) {
          oStepDelivery.setValidated(false);
        }
        if (oStep1) {
          oStep1.setValidated(false);
          oWizard.discardProgress(oStep1);
          oWizard.goToStep(oStep1, true);
        }
      }

      var oSelectOrderType = this.byId("selOrderTypeDropdown");
      if (oSelectOrderType) {
        oSelectOrderType.setSelectedKey("");
        oSelectOrderType.setValueState("None");
      }

      var oSelectTvLicense = this.byId("selTvLicenseTypeDropdown");
      if (oSelectTvLicense) {
        oSelectTvLicense.setSelectedKey("");
        oSelectTvLicense.setValueState("None");
      }

      this._syncTvLicenseState();
      this._updateConsentStepValidation();
      this._updateProductsStepValidation();
      this._updateDeliveryStepValidation();
      this.recalculateTotals();
      this._updatePendingActionText();
      this._applyWizardNextButtonText("stepCustomer");
      this._syncReviewCancelButton("stepCustomer");

      var oPage = this.byId("customerWizardPage");
      if (oPage && typeof oPage.scrollTo === "function") {
        oPage.scrollTo(0, 0);
      }
    }
  });
});