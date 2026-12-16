const z = require('zod');

const updateItemSchema = z.object({
  name: z.string().min(1).optional(),
  category: z.enum(['top', 'bottom', 'one_piece', 'layer', 'shoe', 'accessory']).optional(),
});

module.exports = {
  updateItemSchema,
};