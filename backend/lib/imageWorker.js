const { compressImage } = require('./imageEngine');
const { HttpError } = require('./validate');

process.once('message', async ({ file, settings }) => {
  try {
    const result = await compressImage(file, settings);
    process.send({ result });
  } catch (error) {
    process.send({
      error: error instanceof HttpError ? error.message : 'The encoder could not process this image.',
      status: error instanceof HttpError ? error.status : 422,
    });
  }
});
