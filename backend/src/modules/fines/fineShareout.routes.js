import express from 'express';
import { protect } from '../../middleware/auth.middleware.js';
import { requireModule } from '../../middleware/module.middleware.js';
import { requireChamaMember, requireChamaChairperson, requireChamaTreasurer, requireChamaTreasurerOrChairperson } from '../../middleware/chama.middleware.js';
import * as controller from './fineShareout.controller.js';

const router = express.Router();
router.use(protect);
router.get('/:id/fine-shareouts', requireChamaMember, requireModule('fines'), controller.list);
router.post('/:id/fine-shareouts', requireChamaMember, requireModule('fines'), requireChamaTreasurerOrChairperson, controller.create);
router.patch('/:id/fine-shareouts/:shareoutId/approve', requireChamaMember, requireModule('fines'), requireChamaChairperson, controller.approve);
router.patch('/:id/fine-shareouts/:shareoutId/items/:itemId/pay', requireChamaMember, requireModule('fines'), requireChamaTreasurer, controller.payItem);
router.patch('/:id/fine-shareouts/:shareoutId/items/pay-bulk', requireChamaMember, requireModule('fines'), requireChamaTreasurer, controller.payItems);
router.patch('/:id/fine-shareouts/:shareoutId/cancel', requireChamaMember, requireModule('fines'), requireChamaTreasurerOrChairperson, controller.cancel);
export default router;
