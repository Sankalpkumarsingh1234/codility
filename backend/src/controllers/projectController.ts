import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth';
import { prisma } from '../db';

export async function listProjects(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const userProjects = await prisma.projectUser.findMany({
      where: { userId: req.user.id },
      include: { project: true },
    });

    return res.json(userProjects.map((p) => p.project));
  } catch (error) {
    return res.status(500).json({ error: 'Failed to list projects' });
  }
}

export async function createProject(req: AuthenticatedRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized' });
  const { name, description } = req.body;

  if (!name) {
    return res.status(400).json({ error: 'Project name is required' });
  }

  try {
    // Get user's org or create default org
    let org = await prisma.organization.findFirst({
      where: { projects: { some: { users: { some: { userId: req.user.id } } } } },
    });

    if (!org) {
      org = await prisma.organization.create({
        data: { name: `${req.user.email}'s Org` },
      });
    }

    const project = await prisma.$transaction(async (tx) => {
      const p = await tx.project.create({
        data: {
          name,
          description,
          organizationId: org!.id,
        },
      });

      await tx.projectUser.create({
        data: {
          userId: req.user!.id,
          projectId: p.id,
          role: 'ADMIN',
        },
      });

      // Default queue
      await tx.queue.create({
        data: {
          name: 'default',
          projectId: p.id,
          priority: 1,
          concurrencyLimit: 5,
        },
      });

      return p;
    });

    return res.status(201).json(project);
  } catch (error) {
    console.error('Create project error:', error);
    return res.status(500).json({ error: 'Failed to create project' });
  }
}
