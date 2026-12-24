import sharp from 'sharp';

/**
 * Generate a thumbnail from base64 image data
 */
export async function generateThumbnail(base64Data: string): Promise<string | null> {
	try {
		// Extract the actual base64 content (remove data:image/...;base64, prefix)
		const matches = base64Data.match(/^data:image\/(\w+);base64,(.+)$/);
		if (!matches) return null;

		const imageBuffer = Buffer.from(matches[2], 'base64');

		// Generate thumbnail (128x170, as a character's is made on import)
		const thumbnailBuffer = await sharp(imageBuffer)
			.resize(128, 170, { fit: 'cover' })
			.png({ quality: 80 })
			.toBuffer();

		return `data:image/png;base64,${thumbnailBuffer.toString('base64')}`;
	} catch (error) {
		console.warn('Failed to generate thumbnail:', error);
		return null;
	}
}
