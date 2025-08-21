// MMM-GooglePhotos.js - Fixed for 2025 Google Photos API Changes
Module.register("MMM-GooglePhotos", {
  defaults: {
    albums: [],
    updateInterval: 1000 * 60,
    sort: "new", // "old", "random"
    uploadAlbum: null,
    condition: {
      fromDate: null,
      toDate: null,
      minWidth: null,
      maxWidth: null,
      minHeight: null,
      maxHeight: null,
      minWHRatio: null,
      maxWHRatio: null,
    },
    showWidth: 1080,
    showHeight: 1920,
    timeFormat: "YYYY/MM/DD HH:mm",
    autoInfoPosition: true,
    debug: false,
    // New config for Picker API
    usePickerAPI: true,
    pickerButtonText: "Select Photos from Google Photos",
    showPickerButton: true,
  },

  requiresVersion: "2.1.0",

  start: function() {
    this.photos = [];
    this.photoIndex = 0;
    this.loaded = false;
    this.updateTimer = null;
    this.pickerInitialized = false;

    this.sendSocketNotification("INIT", this.config);
    this.scheduleUpdateInterval();
  },

  getStyles: function() {
    return ["MMM-GooglePhotos.css"];
  },

  getScripts: function() {
    return ["moment.js"];
  },

  getDom: function() {
    const wrapper = document.createElement("div");
    wrapper.id = "GPHOTO";

    if (!this.loaded) {
      wrapper.innerHTML = this.translate("LOADING");
      wrapper.className = "dimmed light small";
      return wrapper;
    }

    if (this.photos.length === 0) {
      if (this.config.usePickerAPI && this.config.showPickerButton) {
        const button = document.createElement("button");
        button.innerHTML = this.config.pickerButtonText;
        button.className = "gphoto-picker-button";
        button.onclick = () => this.openPhotoPicker();
        wrapper.appendChild(button);
      } else {
        wrapper.innerHTML = "No photos available";
        wrapper.className = "dimmed light small";
      }
      return wrapper;
    }

    const photo = this.photos[this.photoIndex];
    if (!photo) return wrapper;

    // Background layer
    const backgroundLayer = document.createElement("div");
    backgroundLayer.id = "GPHOTO_BACK";
    if (photo.baseUrl) {
      backgroundLayer.style.backgroundImage = `url(${photo.baseUrl}=w${this.config.showWidth}-h${this.config.showHeight})`;
    }

    // Current photo layer  
    const currentLayer = document.createElement("div");
    currentLayer.id = "GPHOTO_CURRENT";
    if (photo.baseUrl) {
      currentLayer.style.backgroundImage = `url(${photo.baseUrl}=w${this.config.showWidth}-h${this.config.showHeight})`;
    }

    // Info layer
    const infoLayer = document.createElement("div");
    infoLayer.id = "GPHOTO_INFO";
    
    let timeText = "";
    if (photo.mediaMetadata && photo.mediaMetadata.creationTime) {
      const time = moment(photo.mediaMetadata.creationTime);
      timeText = this.config.timeFormat === "relative" ? time.fromNow() : time.format(this.config.timeFormat);
    }
    
    infoLayer.innerHTML = `
      <div class="title">${photo.filename || "Untitled"}</div>
      <div class="time">${timeText}</div>
    `;

    this.setInfoPosition(infoLayer, photo);

    wrapper.appendChild(backgroundLayer);
    wrapper.appendChild(currentLayer);
    wrapper.appendChild(infoLayer);

    return wrapper;
  },

  setInfoPosition: function(infoLayer, photo) {
    if (typeof this.config.autoInfoPosition === "function") {
      const position = this.config.autoInfoPosition(null, photo);
      if (position && position.length >= 4) {
        infoLayer.style.top = position[0];
        infoLayer.style.left = position[1]; 
        infoLayer.style.bottom = position[2];
        infoLayer.style.right = position[3];
      }
    } else if (this.config.autoInfoPosition === true) {
      const positions = [
        ["10px", "10px", "inherit", "inherit"], // top-left
        ["10px", "inherit", "inherit", "10px"], // top-right  
        ["inherit", "10px", "10px", "inherit"], // bottom-left
        ["inherit", "inherit", "10px", "10px"]  // bottom-right
      ];
      const positionIndex = Math.floor(Date.now() / (15 * 60 * 1000)) % positions.length;
      const position = positions[positionIndex];
      
      infoLayer.style.top = position[0];
      infoLayer.style.left = position[1];
      infoLayer.style.bottom = position[2]; 
      infoLayer.style.right = position[3];
    }
  },

  openPhotoPicker: function() {
    if (!this.pickerInitialized) {
      this.initPhotoPicker();
    }
    this.sendSocketNotification("OPEN_PICKER", {});
  },

  initPhotoPicker: function() {
    // Load Google Picker API
    if (!window.gapi) {
      const script = document.createElement("script");
      script.src = "https://apis.google.com/js/api.js";
      script.onload = () => {
        window.gapi.load('picker', () => {
          this.pickerInitialized = true;
        });
      };
      document.head.appendChild(script);
    }
  },

  scheduleUpdateInterval: function() {
    this.updateTimer = setInterval(() => {
      this.nextPhoto();
    }, this.config.updateInterval);
  },

  nextPhoto: function() {
    if (this.photos.length === 0) return;
    
    if (this.config.sort === "random") {
      this.photoIndex = Math.floor(Math.random() * this.photos.length);
    } else {
      this.photoIndex = (this.photoIndex + 1) % this.photos.length;
    }
    this.updateDom(1000);
  },

  socketNotificationReceived: function(notification, payload) {
    switch (notification) {
      case "INITIALIZED":
        this.loaded = true;
        this.updateDom();
        break;
        
      case "PHOTOS_UPDATED":
        this.photos = payload.photos || [];
        this.filterAndSortPhotos();
        this.updateDom();
        break;
        
      case "PICKER_RESULT":
        if (payload.photos && payload.photos.length > 0) {
          this.photos = payload.photos;
          this.filterAndSortPhotos();
          this.updateDom();
        }
        break;
        
      case "ERROR":
        console.error("MMM-GooglePhotos Error:", payload);
        this.loaded = true;
        this.updateDom();
        break;
    }
  },

  filterAndSortPhotos: function() {
    let filteredPhotos = [...this.photos];

    // Apply filters
    if (this.config.condition) {
      filteredPhotos = filteredPhotos.filter(photo => {
        if (!photo.mediaMetadata) return false;

        const creationTime = new Date(photo.mediaMetadata.creationTime);
        const width = parseInt(photo.mediaMetadata.width);
        const height = parseInt(photo.mediaMetadata.height);
        const whRatio = width / height;

        // Date filters
        if (this.config.condition.fromDate && creationTime < new Date(this.config.condition.fromDate)) {
          return false;
        }
        if (this.config.condition.toDate && creationTime > new Date(this.config.condition.toDate)) {
          return false;
        }

        // Dimension filters
        if (this.config.condition.minWidth && width < this.config.condition.minWidth) return false;
        if (this.config.condition.maxWidth && width > this.config.condition.maxWidth) return false;
        if (this.config.condition.minHeight && height < this.config.condition.minHeight) return false;
        if (this.config.condition.maxHeight && height > this.config.condition.maxHeight) return false;

        // Ratio filters
        if (this.config.condition.minWHRatio && whRatio < this.config.condition.minWHRatio) return false;
        if (this.config.condition.maxWHRatio && whRatio > this.config.condition.maxWHRatio) return false;

        return true;
      });
    }

    // Sort photos
    if (this.config.sort === "new") {
      filteredPhotos.sort((a, b) => {
        const timeA = new Date(a.mediaMetadata?.creationTime || 0);
        const timeB = new Date(b.mediaMetadata?.creationTime || 0);
        return timeB - timeA;
      });
    } else if (this.config.sort === "old") {
      filteredPhotos.sort((a, b) => {
        const timeA = new Date(a.mediaMetadata?.creationTime || 0);
        const timeB = new Date(b.mediaMetadata?.creationTime || 0);
        return timeA - timeB;
      });
    }

    this.photos = filteredPhotos;
    this.photoIndex = 0;
  },

  suspend: function() {
    if (this.updateTimer) {
      clearInterval(this.updateTimer);
      this.updateTimer = null;
    }
  },

  resume: function() {
    this.scheduleUpdateInterval();
  },

  notificationReceived: function(notification, payload, sender) {
    if (notification === "GPHOTO_UPLOAD" && this.config.uploadAlbum) {
      this.sendSocketNotification("UPLOAD", {
        path: payload,
        albumName: this.config.uploadAlbum
      });
    } else if (notification === "GPHOTO_NEXT") {
      this.nextPhoto();
    } else if (notification === "GPHOTO_PREVIOUS") {
      if (this.photos.length === 0) return;
      this.photoIndex = this.photoIndex === 0 ? this.photos.length - 1 : this.photoIndex - 1;
      this.updateDom(1000);
    }
  }
});