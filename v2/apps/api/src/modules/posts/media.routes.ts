import express, { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { IMAGE_ACCEPT, IMAGE_MAX_BYTES, type ImageDto } from '@camprl/shared';
import { AppError } from '../../lib/errors';
import { asyncHandler, authOf } from '../../lib/http';
import { newId } from '../../lib/ids';
import { prisma } from '../../lib/prisma';
import { storage, UPLOAD_ROOT } from '../../lib/storage';
import { requireParticipant } from '../../middlewares/auth';
import { userRateLimit } from '../../middlewares/security';

const MAX_SIDE = 1600;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: IMAGE_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if ((IMAGE_ACCEPT as readonly string[]).includes(file.mimetype)) cb(null, true);
    else cb(new AppError(400, 'Formato não suportado. Use JPG, PNG, WebP ou GIF.', 'BAD_IMAGE'));
  },
});

/**
 * Reprocessa a imagem: corrige a rotação, limita o tamanho e converte para WebP.
 * Isso também remove os metadados (EXIF), que podem conter a localização (GPS)
 * de onde a foto foi tirada.
 */
async function processImage(input: Buffer) {
  try {
    const { data, info } = await sharp(input, { animated: true, limitInputPixels: 50_000_000 })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.pageHeight ?? info.height };
  } catch {
    throw new AppError(
      400,
      'Não foi possível ler a imagem. O arquivo pode estar corrompido.',
      'BAD_IMAGE',
    );
  }
}

/** Mídia: /api/media */
export const mediaRouter = Router();

mediaRouter.post(
  '/images',
  requireParticipant,
  userRateLimit({
    limit: 30,
    windowMinutes: 10,
    message: 'Você enviou muitas imagens. Aguarde alguns minutos.',
  }),
  upload.single('image'),
  asyncHandler(async (req, res) => {
    const { user } = authOf(req);
    if (!req.file) throw new AppError(400, 'Selecione uma imagem.', 'BAD_IMAGE');

    const { data, width, height } = await processImage(req.file.buffer);
    const id = newId();
    const storageKey = `${id}.webp`;
    await storage.put(storageKey, data);
    await prisma.postImage.create({
      data: { id, uploaderId: user.id, storageKey, width, height, bytes: data.length },
    });

    const body: ImageDto = { id, url: storage.publicUrl(storageKey), width, height };
    res.status(201).json(body);
  }),
);

/** Arquivos públicos: nomes aleatórios e imutáveis, então podem ficar em cache por 1 ano. */
export const mediaFiles = express.static(UPLOAD_ROOT, {
  index: false,
  dotfiles: 'deny',
  immutable: true,
  maxAge: '365d',
  fallthrough: true, // arquivo inexistente segue para o 404 padrão
});
