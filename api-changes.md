# MMM-GooglePhotos Fix for 2025 API Changes

This fix addresses the Google Photos API changes that took effect in March 2025, which broke the original MMM-GooglePhotos module.

## What Changed

Google removed the ability for third-party applications to directly browse your entire Google Photos library. Instead, apps must now use the **Photos Picker API**, which requires users to manually select which photos they want to share with the application.

## Installation and Setup

### 1. Update Your Module Files

Replace the following files in your `~/MagicMirror/modules/MMM-GooglePhotos/` directory:

- `MMM-GooglePhotos.js` (main module file)
- `node_helper.js` (backend helper)

### 2. Update Your Configuration

Add the new configuration options to your `config/config.js`:

```javascript
{
  module: "MMM-GooglePhotos",
  position: "top_right",
  config: {
    albums: [], // This is now used for filtering, not direct access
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
    
    // New options for Picker API
    usePickerAPI: true, // Set to true for new API
    pickerButtonText: "Select Photos from Google Photos",
    showPickerButton: true, // Show button when no photos are selected
  }
}
```

### 3. Google Cloud Console Setup

You'll need to update your Google Cloud Console project:

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Select your Magic Mirror project (or create a new one)
3. Enable the **Photos Library API**
4. Update your OAuth 2.0 scopes to include:
   - `https://www.googleapis.com/auth/photoslibrary.readonly`
   - `https://www.googleapis.com/auth/photoslibrary.sharing`

### 4. Authentication Update

You may need to re-authenticate with the new scopes:

1. Delete your existing `token.json` file
2. Run the authentication setup again:
   ```bash
   cd ~/MagicMirror/modules/MMM-GooglePhotos
   node authenticate.js
   ```

## How to Use the New System

### Method 1: Photo Picker (Recommended)

1. Start your Magic Mirror
2. The module will show a "Select Photos from Google Photos" button
3. Click the button to generate a picker HTML file
4. Open the generated HTML file in a web browser
5. Use the Google Photos Picker to select your desired photos
6. Download the configuration file and place it in your module directory
7. Restart Magic Mirror

### Method 2: Manual Photo Selection

If the picker doesn't work perfectly, you can manually create a `selected_photos.json` file:

```json
{
  "photos": [
    {
      "id": "photo_id_1",
      "filename": "IMG_001.jpg",
      "baseUrl": "https://lh3.googleusercontent.com/...",
      "mediaMetadata": {
        "creationTime": "2025-01-15T10:30:00Z",
        "width": 1920,
        "height": 1080
      }
    }
  ],
  "lastUpdated": "2025-08-20T12:00:00Z"
}
```

## Key Changes from Original Module

1. **No Direct Album Access**: The module can no longer directly browse your Google Photos albums
2. **User Selection Required**: Users must manually select which photos to display
3. **Picker Integration**: Added Google Photos Picker API support
4. **Cached Photos**: Selected photos are cached locally to avoid repeated API calls
5. **Fallback UI**: Shows a selection button when no photos are available

## Troubleshooting

### "Authentication Required" Error
- Delete `token.json` and re-run authentication
- Ensure your Google Cloud project has the correct scopes enabled

### "No Photos Available"
- Make sure you've selected photos using the picker
- Check that `selected_photos.json` exists and contains valid data

### Picker Not Working
- Ensure you have a valid Google Cloud API key
- Check that the Photos Library API is enabled
- Verify your OAuth consent screen is configured correctly

### Photos Not Updating
- The module now relies on manually selected photos
- To add new photos, you'll need to use the picker again
- Consider setting up a routine to periodically refresh your selection

## Migration from Old Version

1. **Backup your current configuration**
2. **Update the module files** with the fixed versions
3. **Add new configuration options**
4. **Re-authenticate** if needed
5. **Select your photos** using the picker
6. **Test the module**

## Limitations of New API

- No automatic discovery of new photos
- Users must manually select photos to display
- Limited to photos explicitly shared with the application
- Maximum of 50-100 photos per selection (Google's limit)
- Photos must be re-selected periodically for fresh content

## Alternative Solutions

If the picker-based approach doesn't meet your needs, consider these alternatives:

### Option 1: Shared Albums
Create a dedicated shared album in Google Photos and manually add photos you want to display. The module can potentially still access shared albums.

### Option 2: Local Photo Directory
Store photos locally and use a different Magic Mirror photo module like `MMM-ImageSlideshow`:

```javascript
{
  module: 'MMM-ImageSlideshow',
  position: 'fullscreen_below',
  config: {
    imagePaths: ['modules/MMM-GooglePhotos/local_photos/'],
    slideshowSpeed: 10000,
  }
}
```

### Option 3: Google Drive Integration
Use Google Drive API instead, which has less restrictive access:

```javascript
{
  module: 'MMM-GoogleDriveSlideshow',
  position: 'fullscreen_below',
  config: {
    folderId: 'your_google_drive_folder_id',
    updateInterval: 60000,
  }
}
```

## CSS Customization

The fixed module maintains compatibility with existing CSS customizations:

```css
/* Hide photo info */
#GPHOTO_INFO {
  display: none;
}

/* Customize picker button */
.gphoto-picker-button {
  background: #4285f4;
  color: white;
  border: none;
  padding: 15px 30px;
  border-radius: 8px;
  font-size: 16px;
  cursor: pointer;
  margin: 20px auto;
  display: block;
}

.gphoto-picker-button:hover {
  background: #3367d6;
}

/* Adjust photo positioning */
#GPHOTO_CURRENT {
  background-size: cover; /* or contain */
}

/* Add opacity to photos */
#GPHOTO_CURRENT {
  opacity: 0.8;
}
```

## Advanced Configuration

### Automatic Photo Refresh
Set up a cron job to periodically trigger photo re-selection:

```bash
# Add to crontab (crontab -e)
0 6 * * 0 /home/pi/refresh_photos.sh
```

Create `refresh_photos.sh`:
```bash
#!/bin/bash
cd /home/pi/MagicMirror/modules/MMM-GooglePhotos
# Trigger photo refresh notification
curl -X POST http://localhost:8080/api/notification \
  -H "Content-Type: application/json" \
  -d '{"notification": "GPHOTO_REFRESH"}'
```

### Integration with Other Modules

The fixed module supports these notifications:

- `GPHOTO_NEXT` - Skip to next photo
- `GPHOTO_PREVIOUS` - Go to previous photo  
- `GPHOTO_UPLOAD` - Upload a photo (if upload album configured)
- `GPHOTO_REFRESH` - Refresh photo selection

Example integration with `MMM-TelegramBot`:
```javascript
// In your TelegramBot module config
{
  commands: {
    "nextphoto": {
      command: "next_photo",
      description: "Show next photo"
    }
  }
}
```

## Backup and Recovery

### Backup Important Files
```bash
cd ~/MagicMirror/modules/MMM-GooglePhotos
cp credentials.json credentials.json.bak
cp token.json token.json.bak
cp selected_photos.json selected_photos.json.bak
```

### Recovery Process
1. Restore backup files
2. Restart Magic Mirror
3. If authentication fails, re-run setup

## Performance Optimization

### Reduce Image Size
Configure appropriate dimensions for your display:

```javascript
config: {
  showWidth: 1920,  // Match your display width
  showHeight: 1080, // Match your display height
}
```

### Optimize Update Interval
```javascript
config: {
  updateInterval: 300000, // 5 minutes (minimum 10 seconds)
}
```

### Filter Photos Efficiently
```javascript
config: {
  condition: {
    minWidth: 800,     // Exclude small images
    maxWHRatio: 2,     // Exclude very wide panoramas
    fromDate: "2023-01-01", // Only recent photos
  }
}
```

## Support and Updates

This fix is a community solution for the API changes. For ongoing support:

1. Check the [original repository](https://github.com/hermanho/MMM-GooglePhotos) for updates
2. Monitor Google's [Photos API documentation](https://developers.google.com/photos) for changes
3. Consider contributing improvements back to the community

## Version Compatibility

- **Magic Mirror**: v2.26.0 or higher
- **Node.js**: v18 or higher
- **Google Photos API**: v1 (2025 restrictions)

## Future Considerations

Google may continue to modify their API. Potential future changes:
- Further restrictions on photo access
- Changes to picker API functionality
- New authentication requirements

Stay updated with Google's developer announcements and be prepared to adapt the module accordingly.