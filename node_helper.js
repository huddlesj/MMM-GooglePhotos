// node_helper.js - Fixed for 2025 Google Photos API Changes
const NodeHelper = require("node_helper");
const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");
const moment = require("moment");

module.exports = NodeHelper.create({
  start: function() {
    this.config = {};
    this.photos = [];
    this.albums = [];
    this.oauth2Client = null;
    this.photosClient = null;
    this.isInitialized = false;
  },

  socketNotificationReceived: function(notification, payload) {
    switch (notification) {
      case "INIT":
        this.config = { ...payload };
        this.initialize();
        break;
        
      case "OPEN_PICKER":
        this.handlePickerRequest();
        break;
        
      case "PICKER_PHOTOS":
        this.handlePickerPhotos(payload);
        break;
        
      case "UPLOAD":
        this.uploadPhoto(payload.path, payload.albumName);
        break;
    }
  },

  async initialize() {
    try {
      await this.setupGoogleAuth();
      this.isInitialized = true;
      this.sendSocketNotification("INITIALIZED", {});
      
      if (!this.config.usePickerAPI) {
        // Try to load photos using the old method (will likely fail)
        await this.loadPhotosLegacy();
      } else {
        // For Picker API, wait for user interaction
        this.log("Ready to use Photo Picker API");
      }
    } catch (error) {
      this.error("Initialization failed:", error.message);
      this.sendSocketNotification("ERROR", { message: error.message });
    }
  },

  async setupGoogleAuth() {
    const credentialsPath = path.resolve(__dirname, "credentials.json");
    const tokenPath = path.resolve(__dirname, "token.json");

    if (!fs.existsSync(credentialsPath)) {
      throw new Error("credentials.json not found. Please follow setup instructions.");
    }

    const credentials = JSON.parse(fs.readFileSync(credentialsPath));
    const { client_secret, client_id, redirect_uris } = credentials.installed || credentials.web;

    this.oauth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

    // Load existing token
    if (fs.existsSync(tokenPath)) {
      const token = JSON.parse(fs.readFileSync(tokenPath));
      this.oauth2Client.setCredentials(token);
      
      // Check if token needs refresh
      if (token.expiry_date && Date.now() >= token.expiry_date) {
        try {
          const { credentials: newToken } = await this.oauth2Client.refreshAccessToken();
          this.oauth2Client.setCredentials(newToken);
          fs.writeFileSync(tokenPath, JSON.stringify(newToken));
          this.log("Token refreshed successfully");
        } catch (error) {
          this.error("Token refresh failed:", error.message);
          throw new Error("Authentication required. Please re-run authentication setup.");
        }
      }
    } else {
      throw new Error("token.json not found. Please complete authentication setup first.");
    }

    // Initialize Photos API client with new scopes
    // Note: google.photoslibrary might not be available in all googleapis versions
    // We'll use direct HTTP requests as fallback
    try {
      this.photosClient = google.photoslibrary({ 
        version: 'v1', 
        auth: this.oauth2Client 
      });
    } catch (error) {
      this.log("Direct photoslibrary client not available, will use HTTP requests");
      this.photosClient = null;
    }
  },

  async loadPhotosLegacy() {
    // This method will likely fail with new API restrictions
    try {
      let albumsResponse;
      
      if (this.photosClient) {
        // Use googleapis client if available
        albumsResponse = await this.photosClient.albums.list({
          pageSize: 50
        });
      } else {
        // Use direct HTTP request as fallback
        const response = await this.makePhotosAPIRequest('https://photoslibrary.googleapis.com/v1/albums?pageSize=50');
        albumsResponse = { data: response };
      }

      if (!albumsResponse.data.albums) {
        this.log("No albums found or access denied");
        return;
      }

      let allPhotos = [];
      
      for (const album of albumsResponse.data.albums) {
        if (this.config.albums.length === 0 || this.config.albums.includes(album.title)) {
          try {
            let photosResponse;
            
            if (this.photosClient) {
              photosResponse = await this.photosClient.mediaItems.search({
                requestBody: {
                  albumId: album.id,
                  pageSize: 100
                }
              });
            } else {
              // Use direct HTTP request
              const response = await this.makePhotosAPIRequest('https://photoslibrary.googleapis.com/v1/mediaItems:search', 'POST', {
                albumId: album.id,
                pageSize: 100
              });
              photosResponse = { data: response };
            }

            if (photosResponse.data.mediaItems) {
              allPhotos.push(...photosResponse.data.mediaItems);
            }
          } catch (error) {
            this.error(`Failed to load photos from album ${album.title}:`, error.message);
          }
        }
      }

      this.photos = allPhotos;
      this.sendSocketNotification("PHOTOS_UPDATED", { photos: this.photos });
      
    } catch (error) {
      this.error("Legacy photo loading failed (expected with new API):", error.message);
      // This is expected - fallback to picker API
    }
  },

  async makePhotosAPIRequest(url, method = 'GET', body = null) {
    const fetch = require('node-fetch');
    
    const options = {
      method: method,
      headers: {
        'Authorization': `Bearer ${this.oauth2Client.credentials.access_token}`,
        'Content-Type': 'application/json'
      }
    };

    if (body && method !== 'GET') {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);
    
    if (!response.ok) {
      throw new Error(`Photos API request failed: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  },

  handlePickerRequest() {
    // Generate the picker HTML content
    const pickerHtml = this.generatePickerHTML();
    
    // Write to a temporary HTML file that can be opened
    const tempHtmlPath = path.resolve(__dirname, "temp_picker.html");
    fs.writeFileSync(tempHtmlPath, pickerHtml);
    
    this.log("Photo picker HTML generated. Open temp_picker.html in your browser to select photos.");
    this.sendSocketNotification("PICKER_READY", { 
      htmlPath: tempHtmlPath,
      message: "Open the generated HTML file in your browser to select photos"
    });
  },

  generatePickerHTML() {
    return `
<!DOCTYPE html>
<html>
<head>
    <title>Google Photos Picker for Magic Mirror</title>
    <script src="https://apis.google.com/js/api.js"></script>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        .picker-container { max-width: 800px; margin: 0 auto; }
        .instructions { background: #f0f0f0; padding: 15px; border-radius: 5px; margin-bottom: 20px; }
        button { background: #4285f4; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer; }
        button:hover { background: #3367d6; }
        .selected-photos { margin-top: 20px; }
        .photo-item { display: inline-block; margin: 10px; text-align: center; }
        .photo-item img { max-width: 150px; max-height: 150px; border-radius: 4px; }
        .export-section { margin-top: 20px; padding: 20px; border: 1px solid #ddd; border-radius: 5px; }
    </style>
</head>
<body>
    <div class="picker-container">
        <h1>Google Photos Picker for Magic Mirror</h1>
        
        <div class="instructions">
            <h3>Instructions:</h3>
            <ol>
                <li>Click "Select Photos" to choose photos from your Google Photos</li>
                <li>Select the photos you want to display on your Magic Mirror</li>
                <li>Copy the generated configuration and paste it into your node_helper.js</li>
            </ol>
        </div>

        <button onclick="openPicker()">Select Photos from Google Photos</button>

        <div id="selected-photos" class="selected-photos" style="display: none;">
            <h3>Selected Photos:</h3>
            <div id="photo-list"></div>
        </div>

        <div id="export-section" class="export-section" style="display: none;">
            <h3>Configuration for Magic Mirror:</h3>
            <p>Copy this data and save it as 'selected_photos.json' in your module directory:</p>
            <textarea id="config-output" rows="10" style="width: 100%; font-family: monospace;"></textarea>
            <br><br>
            <button onclick="downloadConfig()">Download Configuration File</button>
        </div>
    </div>

    <script>
        let selectedPhotos = [];

        function onApiLoad() {
            gapi.load('picker', {});
        }

        function openPicker() {
            const picker = new google.picker.PickerBuilder()
                .addView(google.picker.ViewId.PHOTOS)
                .setOAuthToken('${this.oauth2Client.credentials.access_token || 'YOUR_ACCESS_TOKEN'}')
                .setDeveloperKey('YOUR_DEVELOPER_KEY') // You'll need to add your API key
                .setCallback(pickerCallback)
                .build();
            picker.setVisible(true);
        }

        function pickerCallback(data) {
            if (data[google.picker.Response.ACTION] === google.picker.Action.PICKED) {
                selectedPhotos = data[google.picker.Response.DOCUMENTS];
                displaySelectedPhotos();
                generateConfig();
            }
        }

        function displaySelectedPhotos() {
            const photoList = document.getElementById('photo-list');
            const selectedSection = document.getElementById('selected-photos');
            
            photoList.innerHTML = '';
            selectedPhotos.forEach(photo => {
                const photoDiv = document.createElement('div');
                photoDiv.className = 'photo-item';
                photoDiv.innerHTML = \`
                    <img src="\${photo[google.picker.Document.THUMBNAILS][0].url}" alt="Selected photo">
                    <br><small>\${photo[google.picker.Document.NAME]}</small>
                \`;
                photoList.appendChild(photoDiv);
            });
            
            selectedSection.style.display = 'block';
        }

        function generateConfig() {
            const config = {
                photos: selectedPhotos.map(photo => ({
                    id: photo[google.picker.Document.ID],
                    filename: photo[google.picker.Document.NAME],
                    baseUrl: photo[google.picker.Document.URL],
                    mediaMetadata: {
                        creationTime: photo[google.picker.Document.LAST_EDITED_UTC],
                        width: photo[google.picker.Document.WIDTH] || 1920,
                        height: photo[google.picker.Document.HEIGHT] || 1080
                    }
                })),
                lastUpdated: new Date().toISOString()
            };

            document.getElementById('config-output').value = JSON.stringify(config, null, 2);
            document.getElementById('export-section').style.display = 'block';
        }

        function downloadConfig() {
            const config = document.getElementById('config-output').value;
            const blob = new Blob([config], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'selected_photos.json';
            a.click();
            URL.revokeObjectURL(url);
        }

        // Load the API
        onApiLoad();
    </script>
</body>
</html>`;
  },

  handlePickerPhotos(payload) {
    if (payload && payload.photos) {
      this.photos = payload.photos;
      this.sendSocketNotification("PHOTOS_UPDATED", { photos: this.photos });
      this.log(`Loaded ${this.photos.length} photos from picker`);
    }
  },

  async uploadPhoto(photoPath, albumName) {
    if (!this.isInitialized) {
      this.error("Not initialized");
      return;
    }

    try {
      // Find or create album
      let album = this.albums.find(a => a.title === albumName);
      if (!album) {
        let albumResponse;
        
        if (this.photosClient) {
          albumResponse = await this.photosClient.albums.create({
            requestBody: { album: { title: albumName } }
          });
        } else {
          const response = await this.makePhotosAPIRequest('https://photoslibrary.googleapis.com/v1/albums', 'POST', {
            album: { title: albumName }
          });
          albumResponse = { data: response };
        }
        
        album = albumResponse.data;
        this.albums.push(album);
      }

      // Upload photo
      const photoBuffer = fs.readFileSync(photoPath);
      
      if (this.photosClient) {
        const uploadResponse = await this.photosClient.mediaItems.batchCreate({
          requestBody: {
            albumId: album.id,
            newMediaItems: [{
              description: `Uploaded from Magic Mirror at ${moment().format()}`,
              simpleMediaItem: {
                fileName: path.basename(photoPath),
                uploadToken: photoBuffer.toString('base64')
              }
            }]
          }
        });
        this.log("Photo uploaded successfully:", uploadResponse.data);
      } else {
        // Direct HTTP upload (more complex, requires multi-step process)
        this.log("HTTP upload not implemented yet - please use googleapis client");
      }
      
    } catch (error) {
      this.error("Upload failed:", error.message);
    }
  },

  // Utility methods
  log: function(message, ...args) {
    if (this.config.debug) {
      console.log(`[MMM-GooglePhotos] ${message}`, ...args);
    }
  },

  error: function(message, ...args) {
    console.error(`[MMM-GooglePhotos] ${message}`, ...args);
  }
});