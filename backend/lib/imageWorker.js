const { compressImage, validateStagedImage } = require('./imageEngine');
const { HttpError } = require('./validate');

process.once('message', async ({ file, settings, operation }) => {
  try {
    const result = operation === 'inspect' ? await validateStagedImage(file) : await compressImage(file, settings);
    process.send({ result });
  } catch (error) {
    process.send({
      error: error instanceof HttpError ? error.message : 'The encoder could not process this image.',
      status: error instanceof HttpError ? error.status : 422,
    });
  }
});
