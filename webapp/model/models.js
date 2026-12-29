sap.ui.define([
  "sap/ui/model/json/JSONModel",
  "sap/ui/Device"
], function (JSONModel, Device) {
  "use strict";

  return {
    createDeviceModel: function () {
      var oModel = new JSONModel(Device);
      oModel.setDefaultBindingMode("OneWay");
      return oModel;
    },

    createAppStateModel: function (oResourceBundle) {
      var fnT = function (sKey, sFallback, aArgs) {
        return (oResourceBundle && typeof oResourceBundle.getText === "function")
          ? oResourceBundle.getText(sKey, aArgs)
          : sFallback;
      };
      var dToday = new Date();
      var aMonthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      var sDayPadded = (dToday.getDate() < 10 ? "0" : "") + dToday.getDate();
      var sTodayFormatted = aMonthNames[dToday.getMonth()] + " " + sDayPadded + ", " + dToday.getFullYear();

      var oInitialState = {
        currentStep: 1,
        // Customer session data (empty initially until selected or created)
        customer: {
          bpNumber: "",
          name: "",
          firstName: "",
          lastName: "",
          title: "Mr.",
          telephone: "",
          email: "",
          type: "Individual",
          dateOfBirth: "",
          gender: "Male",
          idType: "SA ID Number",
          idPassport: "",
          companyName: "",
          regNo: "",
          vatNo: "",
          authRepTitle: "Mr.",
          authRepFirstName: "",
          authRepSurname: "",
          contactPerson: "",
          language: "English",
          LoyaltyNumber: "",
          plusMoreNumber: "",
          salesOrg: "1000",
          distChannel: "10",
          division: "00",
          selectedBpNumber: "",
          addressUpdated: false,
          address: {
            street: "",
            city: "",
            postalCode: "",
            region: "",
            country: "ZA",
            formatted: "",
            type: fnT("defaultBillingAddrType", "Default / Billing"),
            status: "",
            statusState: "None"
          }
        },
        // Marketing information (Step 3)
        marketing: {
          marketToYou: "",
          marketingLanguage: "",
          marketingCorrespondenceMethod: "",
          statementCorrespondenceMethod: "",
          registerMoreLoyalty: "",
          creditBureauCheck: ""
        },
        // Consent preferences
        consent: {
          email: true,
          sms: true,
          phone: false,
          partners: false,
          capturedBy: "GR · 12 Oct 2026 · Store 1042"
        },
        // Order Header
        orderHeader: {
          orderType: "",
          orderTypeName: "",
          orderTypeDesc: "",
          tvLicenseType: "",
          tvLicenseTypeText: "",
          tvLicenseRequired: false,
          soldToParty: "",
          shipToParty: "",
          customerReference: "REF-STORE-2026-001",
          requestedDeliveryDate: sTodayFormatted,
          salesOrg: "1000",
          paymentTerms: fnT("paymentTermsValue", "Immediate")
        },
        // Cart and items
        cartTab: "sales",
        deliverySchedules: {
          requestedDate: sTodayFormatted,
          customerName: "BM1 TEST1"
        },
        conditions: [
          {
            id: "cond-1",
            conditionType: "PR00 - Price",
            amount: "7\u00a0499,00",
            per: "1 EA",
            value: "7\u00a0499,00 ZAR"
          },
          {
            id: "cond-2",
            conditionType: "K004 - Material Discount",
            amount: "150,00-",
            per: "1 EA",
            value: "150,00- ZAR"
          }
        ],
        cart: [],
        cartCount: 0,
        productsStepValid: false,
        sites: [],
        defaultSite: "",
        deliveryValidationNotices: [],
        deliveryValidationPassed: false,
        deliveryValidationNotice: "",
        // Sourcing status summary per SRS V3.3 decision rules
        sourcingSummary: {
          methodKey: "CND",
          totalItems: 0,
          blockingCount: 0,
          actionableCount: 0,
          hasErrors: false,
          statusState: "None",
          statusTitle: fnT("sourcingNoItemsTitle", "No Items in Cart"),
          statusDescription: fnT("sourcingNoItemsDesc", "Add articles in Step 4 to evaluate inventory sourcing.")
        },
        // Pricing summary breakdown
        pricing: {
          netValue: 0.00,
          discounts: 0.00,
          vat: 0.00,
          deliveryFee: 0.00,
          total: 0.00,
          totalWithDelivery: 0.00
        },
        // Delivery choices and address (Review Shipping 23 fields)
        delivery: {
          methodKey: "CND",
          vsbed: "01",
          methodTitle: fnT("deliveryMethodCND", "Delivery (CND)"),
          methodSubtitle: fnT("deliveryMethodCNDSubtitle", "Deliver to customer address"),
          deliveryMethods: [],
          cndExpanded: true,
          cncExpanded: false,
          cnpExpanded: false,
          // CNC Store Collection Data (from Image 1)
          collectionStore: {
            storeId: "store-centurion",
            storeName: "Centurion Lifestyle Centre",
            address: "Shop 18, Lenchen Ave, Centurion",
            distance: fnT("availableDistanceFormat", "Available · 4.2 km away", ["4.2"])
          },
          collectionStores: [
            {
              storeId: "store-centurion",
              storeName: "Centurion Lifestyle Centre",
              address: "Shop 18, Lenchen Ave, Centurion",
              distance: fnT("availableDistanceFormat", "Available · 4.2 km away", ["4.2"])
            },
            {
              storeId: "store-menlyn",
              storeName: "Menlyn Park Shopping Centre",
              address: "Atterbury Rd & Lois Ave, Menlyn, Pretoria",
              distance: fnT("availableDistanceFormat", "Available · 6.8 km away", ["6.8"])
            },
            {
              storeId: "store-mall-of-africa",
              storeName: "Mall of Africa",
              address: "Magwa Cres, Midrand, Johannesburg",
              distance: fnT("availableDistanceFormat", "Available · 12.1 km away", ["12.1"])
            },
            {
              storeId: "store-sandton-city",
              storeName: "Sandton City Store",
              address: "Rivonia Rd & 5th St, Sandton",
              distance: fnT("availableDistanceFormat", "Available · 18.4 km away", ["18.4"])
            },
            {
              storeId: "store-brooklyn",
              storeName: "Brooklyn Mall",
              address: "Veale St & Fehrsen St, Nieuw Muckleneuk, Pretoria",
              distance: fnT("availableDistanceFormat", "Available · 7.5 km away", ["7.5"])
            }
          ],
          // CNP BOPIS Pickup Point Data (loaded dynamically from ZOAA_SOURCING_WRAPPER_SRV /bopisSet)
          pickupPoint: {
            pointId: "",
            pointName: "",
            BopisSite: "",
            Store: "",
            displayText: "",
            SalesOrg: "",
            Priority: "",
            location: "",
            distance: ""
          },
          pickupPoints: [],
          payee: "",
          payeeText: "",
          payeeEditable: true,
          payeeOptions: [],
          poNumber: "",
          poNumberError: "",
          deliveryType: fnT("deliveryTypeDelivery", "Delivery"),
          requestedDeliveryDate: sTodayFormatted,
          singleShipment: true,
          carrier: "",
          shipping: "",
          incoterms: "",
          sameAsBilling: true,
          shipTo: "",
          shipToName: "",
          shipToOptions: [],
          shipToAddress: {
            street: "",
            city: "",
            state: "",
            postalCode: "",
            country: "",
            phone: ""
          },
          billTo: "",
          billToName: "",
          billToOptions: [],
          billToAddress: {
            street: "",
            city: "",
            state: "",
            postalCode: "",
            country: "",
            phone: ""
          },
          shippingInstructions: "",
          notesToReceiver: "",
          attachments: [],
          address: {
            formatted: "",
            status: "",
            statusState: "None"
          },
          deliveryAddressUpdatePending: false,
          deliveryAddressUpdateError: "",
          deliveryAddressUpdated: false,
          deliveryAddressCustomerTitle: "",
          deliveryAddressCustomerName: "",
          addressCreatedCustomerNo: "",
          userSelectedShipTo: false,
          shipToLocked: false,
          deliveryAddressCapturedViaDialog: false,
          differentAddress: null,
          oaaExternalId: "",
          oaaReservationCreated: false,
          oaaReservationResponse: null,
          oaa: [
            {
              article: "Oslo Dining Chair - Oak",
              requested: 4,
              confirmed: 4,
              earliestDate: "14 Oct 2026",
              statusText: fnT("oaaInStoreStatus", "In store"),
              statusState: "Success"
            },
            {
              article: "Nordic Dining Table",
              requested: 1,
              confirmed: 1,
              earliestDate: "16 Oct 2026",
              statusText: fnT("oaaWarehouse3DaysStatus", "Warehouse - 3 days"),
              statusState: "Information"
            }
          ]
        },
        // Final review and created order
        orderFinal: {
          salesOrderNo: "",
          shipToBp: "",
          shipmentPriority: "",
          shipmentPriorityText: "",
          remarks: "",
          isSaved: false
        },
        // Review and Place Order fields matching specification
        review: {
          shippingDetails: {
            shipTo: "",
            payee: "",
            phoneNumber: "",
            requestedDeliveryDate: sTodayFormatted,
            singleShipment: fnT("yesLabel", "Yes"),
            carrier: "",
            shipping: "",
            incoterms: "",
            shippingInstructions: "",
            notesToReceiver: ""
          },
          billingDetails: {
            billTo: "",
            address: "",
            city: "",
            state: "",
            postalCode: "",
            country: "",
            phoneNumber: ""
          },
          orderDetails: {
            soldTo: "",
            applicationId: "",
            salesOrderType: ""
          }
        }
      };

      return new JSONModel(oInitialState);
    },

    createSalesOrdersModel: function (oResourceBundle) {
      var fnT = function (sKey, sFallback, aArgs) {
        return (oResourceBundle && typeof oResourceBundle.getText === "function")
          ? oResourceBundle.getText(sKey, aArgs)
          : sFallback;
      };
      return new JSONModel({
        orders: [],
        filteredOrders: [],
        filters: {
          searchQuery: "",
          orderTypes: [],
          tvLicenseTypes: [],
          deliveryMethods: [],
          status: ""
        },
        filterOptions: {
          orderTypes: [],
          tvLicenseTypes: [],
          deliveryMethods: []
        }
      });
    }
  };
});
