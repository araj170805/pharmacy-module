import swaggerJsdoc from 'swagger-jsdoc';

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Pharmacy Management System API',
      version: '1.0.0',
      description:
        'Production-ready REST API for Pharmacy Inventory, FEFO Batch Management, Billing, Purchases, Imports, Notifications, and Analytics.',
    },
    servers: [{ url: '/api', description: 'API Base Path' }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
    paths: {
      '/health': { get: { summary: 'Health check', responses: { 200: { description: 'OK' } } } },
      '/auth/login': { post: { summary: 'User login', tags: ['Auth'], responses: { 200: { description: 'Authenticated' } } } },
      '/auth/me': { get: { summary: 'Current user profile', tags: ['Auth'], responses: { 200: { description: 'User profile' } } } },
      '/medicines': {
        get: { summary: 'Search and filter medicines', tags: ['Medicines'], responses: { 200: { description: 'Paginated medicines' } } },
        post: { summary: 'Create medicine', tags: ['Medicines'], responses: { 201: { description: 'Created' } } },
      },
      '/medicines/{id}/availability': {
        get: { summary: 'Check medicine stock & FEFO batches (RX-ready)', tags: ['Medicines'], responses: { 200: { description: 'Availability' } } },
      },
      '/batches': {
        get: { summary: 'List batches', tags: ['Batches'], responses: { 200: { description: 'Paginated batches' } } },
        post: { summary: 'Create manual batch', tags: ['Batches'], responses: { 201: { description: 'Created' } } },
      },
      '/inventory/dashboard': {
        get: { summary: 'Inventory dashboard summary', tags: ['Inventory'], responses: { 200: { description: 'Summary' } } },
      },
      '/inventory/adjustments': {
        post: { summary: 'Adjust batch stock with mandatory reason', tags: ['Inventory'], responses: { 201: { description: 'Adjusted' } } },
      },
      '/purchases/{id}/confirm': {
        post: { summary: 'Confirm purchase and add batch stock atomically', tags: ['Purchases'], responses: { 200: { description: 'Confirmed' } } },
      },
      '/billing/preview-fefo': {
        post: { summary: 'Preview FEFO batch allocations and totals', tags: ['Billing'], responses: { 200: { description: 'Preview' } } },
      },
      '/billing/sales': {
        post: { summary: 'Confirm sale with MongoDB transaction & FEFO deduction', tags: ['Billing'], responses: { 201: { description: 'Invoice created' } } },
      },
      '/returns': {
        post: { summary: 'Process sales return with restock verification', tags: ['Returns'], responses: { 201: { description: 'Return processed' } } },
      },
      '/imports/spreadsheet': {
        post: { summary: 'Upload Excel/CSV for validation preview', tags: ['Imports'], responses: { 201: { description: 'Parsed' } } },
      },
      '/imports/pdf': {
        post: { summary: 'Upload PDF invoice for text/OCR extraction preview', tags: ['Imports'], responses: { 201: { description: 'Extracted' } } },
      },
      '/imports/{id}/confirm': {
        post: { summary: 'Commit validated import job atomically', tags: ['Imports'], responses: { 200: { description: 'Imported' } } },
      },
      '/notifications': {
        get: { summary: 'List expiry and low-stock notifications', tags: ['Notifications'], responses: { 200: { description: 'Notifications' } } },
      },
      '/reports/inventory-valuation': {
        get: { summary: 'Inventory valuation report', tags: ['Reports'], responses: { 200: { description: 'Report' } } },
      },
      '/reports/medicine-sales': {
        get: { summary: 'Medicine-wise sales and profit margin report', tags: ['Reports'], responses: { 200: { description: 'Report' } } },
      },
    },
  },
  apis: [],
};

export const swaggerSpec = swaggerJsdoc(options);
