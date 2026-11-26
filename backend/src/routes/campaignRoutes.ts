import { Router } from 'express';
import { getPublicCampaigns, getPublicCampaignBySlug } from '../controllers/campaignController';

const router = Router();

router.get('/', getPublicCampaigns);
router.get('/:slug', getPublicCampaignBySlug);

export default router;
