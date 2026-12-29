sap.ui.define([
  "sap/ui/core/UIComponent",
  "sap/ui/Device",
  "sap/ui/model/json/JSONModel",
  "sap/ui/salesorder/store/model/models"
], function (UIComponent, Device, JSONModel, models) {
  "use strict";

  return UIComponent.extend("sap.ui.salesorder.store.Component", {
    metadata: {
      manifest: "json"
    },

    /**
     * Component initialization
     */
    init: function () {
      // Call parent init function
      UIComponent.prototype.init.apply(this, arguments);

      // Set the device model
      this.setModel(models.createDeviceModel(), "device");

      var oI18nModel = this.getModel("i18n");
      var oResourceBundle = oI18nModel && typeof oI18nModel.getResourceBundle === "function"
        ? oI18nModel.getResourceBundle()
        : null;

      // Set shared reactive application state model
      this.setModel(models.createAppStateModel(oResourceBundle), "appState");

      // Set shared sales orders model
      this.setModel(models.createSalesOrdersModel(oResourceBundle), "salesOrders");

      // Initialize empty JSON models populated exclusively from backend OData responses
      this.setModel(new JSONModel([]), "customers");
      this.setModel(new JSONModel([]), "addresses");
      this.setModel(new JSONModel({ results: [] }), "artList");

      // Set global message model
      this.setModel(sap.ui.getCore().getMessageManager().getMessageModel(), "messages");

      // Initialize add-ons model for linked value-add products
      var oAddonsModel = new JSONModel({});
      this.setModel(oAddonsModel, "oAddons");
      sap.ui.getCore().setModel(oAddonsModel, "oAddons");

      // Resolve icon asset URLs relative to the UI5 component namespace (works locally and in FLP deployment)
      this.setModel(new JSONModel({
        deliveryTruck: sap.ui.require.toUrl("sap/ui/salesorder/store/css/icons/delivery-truck.png"),
        deliveryTruckBlue: sap.ui.require.toUrl("sap/ui/salesorder/store/css/icons/delivery-truck-blue.png"),
        clickCollectStore: sap.ui.require.toUrl("sap/ui/salesorder/store/css/icons/click-collect-store.png"),
        clickCollectStoreBlue: sap.ui.require.toUrl("sap/ui/salesorder/store/css/icons/click-collect-store-blue.png"),
        googleMapsPin: sap.ui.require.toUrl("sap/ui/salesorder/store/css/icons/google-maps-pin.png"),
        googleMapsPinBlue: sap.ui.require.toUrl("sap/ui/salesorder/store/css/icons/google-maps-pin-blue.png"),
        pinkPin: sap.ui.require.toUrl("sap/ui/salesorder/store/css/icons/pink-pin.png"),
        targetCrosshair: sap.ui.require.toUrl("sap/ui/salesorder/store/css/icons/target-crosshair.png")
      }), "icons");

      // Initialize the router
      this.getRouter().initialize();
    },

    /**
     * Returns content density class based on touch capability
     */
    getContentDensityClass: function () {
      if (!this._sContentDensityClass) {
        if (!Device.support.touch) {
          this._sContentDensityClass = "sapUiSizeCompact";
        } else {
          this._sContentDensityClass = "sapUiSizeCozy";
        }
      }
      return this._sContentDensityClass;
    }
  });
});
