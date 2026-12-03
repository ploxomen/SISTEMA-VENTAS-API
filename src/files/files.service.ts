import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { del, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif']);

@Injectable()
export class FilesService {
  private readonly uploadDir = join(process.cwd(), 'uploads', 'products');
  // Con token se guarda en Vercel Blob (persistente); sin token, en disco (desarrollo local).
  private readonly useBlob = !!process.env.BLOB_READ_WRITE_TOKEN;

  async saveProductImages(files: Express.Multer.File[]) {
    if (!this.useBlob) await mkdir(this.uploadDir, { recursive: true });

    const savedFiles: {
      path: string;
      originalName: string;
      mimeType: string;
      size: number;
    }[] = [];

    try {
      for (const file of files) {
        const extension = extname(file.originalname).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(extension)) {
          throw new Error(`Extensión no permitida: ${extension}`);
        }
        const filename = `${randomUUID()}${extension}`;

        let path: string;
        if (this.useBlob) {
          const blob = await put(`products/${filename}`, file.buffer, {
            access: 'public',
            contentType: file.mimetype,
            addRandomSuffix: false,
          });
          path = blob.url;
        } else {
          await writeFile(join(this.uploadDir, filename), file.buffer);
          path = `/uploads/products/${filename}`;
        }

        savedFiles.push({
          path,
          originalName: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
        });
      }

      return savedFiles;
    } catch (error) {
      // Si falla a mitad de camino, no dejar archivos huérfanos.
      await this.deleteProductImages(savedFiles);
      throw new InternalServerErrorException(
        'No se pudieron guardar las imágenes',
      );
    }
  }

  async deleteProductImages(files: { path: string }[]): Promise<void> {
    await Promise.all(
      files.map(async (file) => {
        try {
          if (file.path.startsWith('http')) {
            await del(file.path);
            return;
          }
          const filename = file.path.split('/').pop();
          if (filename) await unlink(join(this.uploadDir, filename));
        } catch {
          // Archivo ya inexistente o error de red: se ignora para no ocultar el error original.
        }
      }),
    );
  }
}
