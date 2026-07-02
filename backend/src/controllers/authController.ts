import { Response } from 'express';
import { AuthenticatedRequest, JWT_SECRET } from '../middlewares/auth';
import { prisma } from '../db';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';

export async function register(req: AuthenticatedRequest, res: Response) {
  const { email, password, name } = req.body;

  if (!email || !password || !name) {
    return res.status(400).json({ error: 'Email, password, and name are required' });
  }

  try {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(400).json({ error: 'User already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Create user, organization, project in a transaction
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          name,
          role: 'USER',
        },
      });

      const org = await tx.organization.create({
        data: {
          name: `${name}'s Org`,
        },
      });

      const project = await tx.project.create({
        data: {
          name: 'My First Project',
          description: 'Default project to host job queues',
          organizationId: org.id,
        },
      });

      await tx.projectUser.create({
        data: {
          userId: user.id,
          projectId: project.id,
          role: 'ADMIN',
        },
      });

      // Also create a default queue for them
      await tx.queue.create({
        data: {
          name: 'default',
          projectId: project.id,
          priority: 1,
          concurrencyLimit: 5,
        },
      });

      return { user, project };
    });

    const token = jwt.sign(
      { id: result.user.id, email: result.user.email, role: result.user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      token,
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        role: result.user.role,
      },
      project: result.project,
    });
  } catch (error: any) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Failed to register user' });
  }
}

export async function login(req: AuthenticatedRequest, res: Response) {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Get user's projects
    const projectUser = await prisma.projectUser.findFirst({
      where: { userId: user.id },
      include: { project: true },
    });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
      project: projectUser?.project || null,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Failed to login' });
  }
}

export async function getProfile(req: AuthenticatedRequest, res: Response) {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, email: true, name: true, role: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const projects = await prisma.projectUser.findMany({
      where: { userId: user.id },
      include: { project: true },
    });

    return res.json({
      user,
      projects: projects.map((p) => p.project),
    });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to retrieve profile' });
  }
}
